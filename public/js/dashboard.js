/**
 * dashboard.js — User "Lịch sử tạo AI" (Dashboard)
 * Uses a low-frequency fallback poll while the dashboard is visible; live job events handle fast updates.
 * Depends on currentUser from Q-topup.js (loaded first).
 */

let dashboardPollTimer = null;
let dashboardOpen = false;

// ── Page switching ────────────────────────────────────────────────────────────
const PAGES = ["page-home", "page-dashboard", "page-referral", "page-terms", "page-privacy"];

window.showPage = function(pageId) {
  PAGES.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle("hidden", id !== pageId);
  });

  // Update nav active state
  const activeKey = pageId === "page-dashboard" ? "dashboard"
                  : pageId === "page-referral"  ? "referral"
                  : "home";
  document.querySelectorAll(".nav-link[data-page]").forEach(l => {
    l.classList.toggle("active", l.dataset.page === activeKey);
  });
  // "Chọn Model" (data-filter, no data-page) is only active on home
  document.querySelectorAll(".nav-link[data-filter]").forEach(l => {
    l.classList.toggle("active", pageId === "page-home");
  });

  if (pageId === "page-dashboard") {
    dashboardOpen = true;
    loadDashboard();
    startDashboardPoll();
  } else {
    dashboardOpen = false;
    stopDashboardPoll();
  }

  if (pageId === "page-referral" && window.loadReferral) {
    window.loadReferral();
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
};

function startDashboardPoll() {
  stopDashboardPoll();
  dashboardPollTimer = setInterval(() => {
    if (dashboardOpen && !document.hidden) loadDashboard();
  }, 15000);
}

function stopDashboardPoll() {
  if (dashboardPollTimer) { clearInterval(dashboardPollTimer); dashboardPollTimer = null; }
}

// ── Load & render jobs ───────────────────────────────────────────────────────
async function loadDashboard() {
  const user = window.currentUser;
  if (!user) {
    renderDashboardGuest();
    updateDashboardMeta([]);
    return;
  }
  try {
    const res  = await fetch(`/api/jobs/user/${user.userId}`);
    const data = await res.json();
    renderDashboardJobs(data.jobs || []);
    updateDashboardMeta(data.jobs || []);
  } catch (e) {
    console.error("Dashboard load error", e);
  }
}

function updateDashboardMeta(jobs) {
  const total      = jobs.length;
  const queued     = jobs.filter(j => j.status === "queued").length;
  const processing = jobs.filter(j => j.status === "processing").length;
  const done       = jobs.filter(j => j.status === "done").length;
  const failed     = jobs.filter(j => j.status === "failed").length;

  setTxt("dbTotalJobs",      total);
  setTxt("dbQueuedJobs",     queued);
  setTxt("dbProcessingJobs", processing);
  setTxt("dbDoneJobs",       done);

  // Showing X/Y jobs
  setTxt("dbJobCount", `${total} job${total !== 1 ? "s" : ""}`);
}

function setTxt(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function renderDashboardGuest() {
  const el = document.getElementById("dbJobList");
  if (el) el.innerHTML = `
    <div class="db-guest-msg">
      <div style="font-size:40px;margin-bottom:12px">🔐</div>
      <p>Vui lòng <a href="/auth/google" class="db-link">đăng nhập Gmail</a> để xem lịch sử video của bạn.</p>
    </div>`;
}

function renderDashboardJobs(jobs) {
  const el = document.getElementById("dbJobList");
  if (!el) return;

  if (!jobs.length) {
    el.innerHTML = `
      <div class="db-empty">
        <div style="font-size:44px;margin-bottom:12px">🎬</div>
        <p>Bạn chưa có video nào.</p>
        <p style="font-size:13px;color:var(--dim);margin-top:6px">Chọn model AI và bấm "Tạo Video / Ảnh / Âm Thanh" để bắt đầu.</p>
        <button class="db-btn-goto-models" onclick="showPage('page-home')">→ Chọn Model AI</button>
      </div>`;
    return;
  }

  el.innerHTML = jobs.map(job => renderJobCard(job)).join("");
}

function renderJobCard(job) {
  const statusMeta = {
    queued:     { cls: "st-queued",     icon: "⏳", label: "Đang xếp hàng",  color: "#f59e0b" },
    processing: { cls: "st-processing", icon: "⚡", label: "Đang xử lý",     color: "#22d3ee" },
    done:       { cls: "st-done",       icon: "✅", label: "Hoàn thành",      color: "#10b981" },
    failed:     { cls: "st-failed",     icon: "❌", label: "Thất bại",        color: "#ec4899" }
  };
  const s   = statusMeta[job.status] || statusMeta.queued;
  const pct = job.progress || 0;

  const progressBar = (job.status === "queued" || job.status === "processing" || job.status === "done") ? `
    <div class="db-progress-wrap">
      <div class="db-progress-track">
        <div class="db-progress-fill ${job.status === "processing" ? "animated" : ""}"
             style="width:${pct}%;background:${job.status==="done"?"#10b981":"linear-gradient(90deg,#7c3aed,#22d3ee)"}"></div>
      </div>
      <span class="db-progress-pct">${pct}%</span>
    </div>` : "";

  const timeLabel = job.status === "done"
    ? `Hoàn thành lúc ${new Date(job.completedAt).toLocaleString("vi-VN")}`
    : job.status === "processing"
    ? `Bắt đầu xử lý lúc ${new Date(job.processingStartedAt).toLocaleString("vi-VN")}`
    : `Đã gửi lúc ${new Date(job.createdAt).toLocaleString("vi-VN")}`;

  const eta = (job.status === "processing" && job.estimatedSeconds && job.processingStartedAt)
    ? (() => {
        const elapsed = (Date.now() - new Date(job.processingStartedAt).getTime()) / 1000;
        const remaining = Math.max(0, job.estimatedSeconds - elapsed);
        if (remaining < 5) return "Sắp xong...";
        return `~${Math.round(remaining)}s còn lại`;
      })()
    : "";

  const dlLabel = job.modelType === "image" ? "⬇ Tải Ảnh" : job.modelType === "audio" ? "⬇ Tải Âm Thanh" : "⬇ Tải Video";
  const actions = `
    <div class="db-card-actions">
      ${job.status === "done" && job.outputUrl
        ? `<a href="${job.outputUrl}" class="db-btn-download" download>${dlLabel}</a>`
        : ""}
      ${job.status === "queued"
        ? `<button class="db-btn-cancel" onclick="cancelJob('${job.id}')">✕ Hủy</button>`
        : ""}
    </div>`;

  // Ảnh đầu vào người dùng đã tải lên
  const inputThumbs = (job.inputImages && job.inputImages.length)
    ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">
         <span style="font-size:11px;color:var(--muted);align-self:center">Ảnh đầu vào:</span>
         ${job.inputImages.map(u => `<img src="${u}" style="width:46px;height:46px;object-fit:cover;border-radius:8px;border:1px solid var(--border2,#333)">`).join("")}
       </div>`
    : "";

  // Xem trước kết quả khi đã xong
  const resultPreview = (job.status === "done" && job.outputUrl)
    ? (job.modelType === "image"
        ? `<div style="margin-top:10px"><img src="${job.outputUrl}" style="max-width:100%;border-radius:10px;border:1px solid var(--border2,#333)"></div>`
        : job.modelType === "audio"
        ? `<audio controls src="${job.outputUrl}" style="width:100%;margin-top:10px"></audio>`
        : `<video controls src="${job.outputUrl}" style="max-width:100%;border-radius:10px;margin-top:10px;border:1px solid var(--border2,#333)"></video>`)
    : "";

  const noteHtml = job.adminNote
    ? `<div class="db-admin-note">💬 Admin: ${job.adminNote}</div>`
    : (job.demoReason ? `<div class="db-admin-note">ℹ️ ${job.demoReason}</div>` : "");

  return `
    <div class="db-job-card" id="job-${job.id}" data-status="${job.status}">
      <div class="db-job-header">
        <div class="db-job-type-icon ${job.modelType}">${job.modelType==="video"?"🎬":job.modelType==="image"?"🖼️":"🎵"}</div>
        <div class="db-job-title-wrap">
          <div class="db-job-title">${job.modelTitle}</div>
          <div class="db-job-meta">
            <span class="db-status-badge ${s.cls}">${s.icon} ${s.label}</span>
            ${job.duration ? `<span class="db-dur-badge">${job.duration}</span>` : ""}
            <span class="db-cost-badge">${job.demo || job.engine === "demo" ? "Demo · 0 Q" : "−" + job.coinCost + " Q"}</span>
          </div>
        </div>
        ${actions}
      </div>
      ${progressBar}
      ${inputThumbs}
      ${resultPreview}
      <div class="db-job-footer">
        <span class="db-time-label">${timeLabel}</span>
        ${eta ? `<span class="db-eta">${eta}</span>` : ""}
      </div>
      ${noteHtml}
    </div>`;
}

// ── Cancel job ───────────────────────────────────────────────────────────────
window.cancelJob = async function(jobId) {
  if (!confirm("Hủy job này? Coin sẽ được hoàn trả.")) return;
  try {
    const res  = await fetch(`/api/jobs/${jobId}/cancel`, { method: "POST", headers: { "Content-Type": "application/json" } });
    const data = await res.json();
    if (data.success) {
      if (window.loadNavBalance) window.loadNavBalance();
      loadDashboard();
    } else {
      alert(data.error || "Không thể hủy job.");
    }
  } catch (e) { alert("Lỗi kết nối."); }
};

// ── Submit a new job from model card ────────────────────────────────────────
// opts (tuỳ chọn): { provider, model, prompt, imageUrl, images } — khi người dùng chọn API thật
window.submitJob = async function(modelTitle, modelType, duration, coinCost, opts) {
  opts = opts || {};
  const user = window.currentUser;
  if (!user) {
    alert("Vui lòng đăng nhập Gmail để sử dụng tính năng này.");
    window.location.href = "/auth/google";
    return false;
  }
  try {
    const res  = await fetch("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: user.userId, modelTitle, modelType, duration, coinCost,
        provider: opts.provider || null,
        model:    opts.model    || null,
        prompt:   opts.prompt   || null,
        imageUrl: opts.imageUrl || null,
        images:   opts.images   || [],
        projectId: opts.projectId || window.QTBCreatorUnified?.projectId || null,
        workspaceId: opts.workspaceId || (()=>{ try { return localStorage.getItem('qtb_active_workspace_v870') || null; } catch (_) { return null; } })()
      })
    });
    const data = await res.json();
    if (data.success) {
      if (window.loadNavBalance) window.loadNavBalance();
      if (data.warning) alert("⚠️ " + data.warning + "\n(Coin đã được hoàn lại.)");
      if (data.demo && data.message) alert("✅ " + data.message);
      // Switch to dashboard to watch progress
      document.dispatchEvent(new CustomEvent('qtb:job-submitted',{detail:{title:modelTitle,job:data.job||null}}));
      showPage("page-dashboard");
      return true;
    } else {
      if (data.maintenance || res.status === 503) {
        if (window.QTBMaintenance) window.QTBMaintenance.show(data.error);
        else alert(data.error || 'Tính năng đang trong quá trình sửa chữa và nâng cấp. Quý khách vui lòng chờ trong thời gian tới. Cảm ơn quý khách!');
      } else if (res.status === 402) {
        alert("Không đủ Coin. Đang mở trang Nạp Coin...");
        if (window.openCoinModal) window.openCoinModal();
      } else {
        alert(data.error || "Có lỗi xảy ra.");
      }
      document.dispatchEvent(new CustomEvent('qtb:job-error',{detail:{message:data.error||'Có lỗi xảy ra.'}}));
      return false;
    }
  } catch (e) { document.dispatchEvent(new CustomEvent('qtb:job-error',{detail:{message:'Lỗi kết nối.'}})); alert("Lỗi kết nối."); return false; }
};

// ── Nav wiring ───────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  // Dashboard nav button
  document.querySelectorAll(".nav-link[data-page='dashboard'], .btn-dash").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      showPage("page-dashboard");
    });
  });

  // Referral / Affiliate nav button ("Giới Thiệu")
  document.querySelectorAll(".nav-link[data-page='referral']").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      showPage("page-referral");
    });
  });

  // Search within dashboard
  const searchEl = document.getElementById("dbSearch");
  if (searchEl) {
    searchEl.addEventListener("input", () => {
      const q = searchEl.value.toLowerCase();
      document.querySelectorAll(".db-job-card").forEach(card => {
        const txt = card.textContent.toLowerCase();
        card.style.display = txt.includes(q) ? "" : "none";
      });
    });
  }

  // Status filter tabs
  document.querySelectorAll(".db-filter-tab").forEach(tab => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".db-filter-tab").forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      const s = tab.dataset.status;
      document.querySelectorAll(".db-job-card").forEach(card => {
        if (!s || card.dataset.status === s) card.style.display = "";
        else card.style.display = "none";
      });
    });
  });
});
