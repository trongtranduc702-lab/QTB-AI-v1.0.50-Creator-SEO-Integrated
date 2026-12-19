/**
 * referral.js — "Giới Thiệu" / Hệ Thống Affiliate page
 * Depends on getUserId() and showToast() from Q-topup.js (loaded first).
 */

const REF_STORAGE_KEY = "qtb_pending_ref";

// Capture ?ref=CODE from the URL as soon as the page loads, so it survives
// the Google login redirect. Stored locally and offered when the user opens
// the referral page (one-time link, user confirms).
(function captureRefParam() {
  try {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref");
    if (ref) {
      localStorage.setItem(REF_STORAGE_KEY, ref.trim());
      // Clean the URL so ?ref= doesn't linger
      params.delete("ref");
      const qs = params.toString();
      const clean = window.location.pathname + (qs ? "?" + qs : "");
      window.history.replaceState({}, "", clean);
    }
  } catch (e) { /* ignore */ }
})();

function fmtCoins(n) {
  return (Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  return d.toLocaleDateString("vi-VN") + " " + d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text);
  }
  // Fallback for non-secure contexts
  return new Promise((resolve, reject) => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); resolve(); }
    catch (e) { reject(e); }
    finally { document.body.removeChild(ta); }
  });
}

let referralData = null;

window.loadReferral = async function() {
  const guestEl = document.getElementById("affGuest");
  const contentEl = document.getElementById("affContent");
  const uid = (typeof getUserId === "function") ? getUserId() : "guest";

  try {
    const res = await fetch("/api/referral/" + encodeURIComponent(uid));
    const data = await res.json();

    if (!data.loggedIn) {
      if (guestEl) guestEl.classList.remove("hidden");
      if (contentEl) contentEl.classList.add("hidden");
      return;
    }

    referralData = data;
    if (guestEl) guestEl.classList.add("hidden");
    if (contentEl) contentEl.classList.remove("hidden");
    renderReferral(data);
  } catch (e) {
    if (guestEl) guestEl.classList.remove("hidden");
    if (contentEl) contentEl.classList.add("hidden");
  }
};

function renderReferral(d) {
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

  // Stats
  set("affRank", d.rankLabel);
  set("affRankSub", "Phần thưởng: " + d.percent + "%");
  set("affWithdrawable", fmtCoins(d.withdrawable));
  set("affTotal", fmtCoins(d.totalEarnings));
  set("affCount", d.referredCount);
  renderWithdraw(d);

  // Rank progress
  if (d.nextRank) {
    set("affNext", "Tiếp theo: " + d.nextRank.label);
    set("affProgressLbl", d.progressLabel);
  } else {
    set("affNext", "🏆 Hạng cao nhất");
    set("affProgressLbl", "Đã đạt hạng cao nhất");
  }
  const bar = document.getElementById("affProgressBar");
  if (bar) bar.style.width = Math.round((d.progress || 0) * 100) + "%";

  // Share
  set("affLink", d.link);
  set("affCode", d.code);

  // Linked / enter-code state
  const linkedBox = document.getElementById("affLinkedBox");
  const enterBox = document.getElementById("affEnterBox");
  if (d.referredBy) {
    set("affLinkedCode", d.referredBy);
    if (linkedBox) linkedBox.classList.remove("hidden");
    if (enterBox) enterBox.classList.add("hidden");
  } else {
    if (linkedBox) linkedBox.classList.add("hidden");
    if (enterBox) enterBox.classList.remove("hidden");
    // Prefill with a pending ref from a shared link (user still confirms)
    const pending = localStorage.getItem(REF_STORAGE_KEY);
    const input = document.getElementById("affRefInput");
    if (input && pending && !input.value && pending.toLowerCase() !== (d.code || "").toLowerCase()) {
      input.value = pending;
    }
  }

  // Config
  if (d.config) {
    set("affRate", d.config.rateVnd);
    set("affMin", d.config.minWithdraw + " XU");
  }

  // Referred users list
  const refList = document.getElementById("affReferredList");
  const refEmpty = document.getElementById("affReferredEmpty");
  if (refList) {
    if (d.referredUsers && d.referredUsers.length) {
      refEmpty && refEmpty.classList.add("hidden");
      refList.innerHTML = d.referredUsers.map(u => {
        const initial = (u.name || "?").trim().charAt(0).toUpperCase();
        const av = u.avatar
          ? `<div class="aff-row-av"><img src="${u.avatar}" alt=""></div>`
          : `<div class="aff-row-av">${initial}</div>`;
        return `<div class="aff-row"><div class="aff-row-left">${av}
          <div><div class="aff-row-name">${escapeHtml(u.name || "Khách hàng")}</div>
          <div class="aff-row-date">Tham gia: ${fmtDate(u.joinedAt)}</div></div></div></div>`;
      }).join("");
    } else {
      refEmpty && refEmpty.classList.remove("hidden");
      refList.innerHTML = "";
    }
  }

  // Reward history list
  const histList = document.getElementById("affHistoryList");
  const histEmpty = document.getElementById("affHistoryEmpty");
  if (histList) {
    if (d.rewardHistory && d.rewardHistory.length) {
      histEmpty && histEmpty.classList.add("hidden");
      histList.innerHTML = d.rewardHistory.map(e => `
        <div class="aff-row"><div class="aff-row-left">
          <div class="aff-row-av">🎁</div>
          <div><div class="aff-row-name">Từ ${escapeHtml(e.fromName || "khách hàng")}</div>
          <div class="aff-row-date">${fmtDate(e.at)} • ${Math.round((e.rate||0)*100)}% của ${e.baseCoins} XU</div></div>
        </div><div class="aff-row-amt">+${fmtCoins(e.coins)} Q</div></div>`).join("");
    } else {
      histEmpty && histEmpty.classList.remove("hidden");
      histList.innerHTML = "";
    }
  }
}

function escapeHtml(s) {
  return String(s || "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ── Wiring ──────────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  // Copy buttons
  document.querySelectorAll(".aff-copy-btn[data-copy]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const target = document.getElementById(btn.dataset.copy);
      const text = target ? target.textContent.trim() : "";
      if (!text || text === "—") return;
      try {
        await copyText(text);
        const old = btn.textContent;
        btn.textContent = "✓ Đã copy";
        setTimeout(() => { btn.textContent = old; }, 1500);
        if (typeof showToast === "function") showToast("📋 Đã copy vào clipboard!");
      } catch (e) {
        if (typeof showToast === "function") showToast("Không thể copy, vui lòng copy thủ công.", true);
      }
    });
  });

  // Link referral code
  const linkBtn = document.getElementById("affLinkBtn");
  if (linkBtn) {
    linkBtn.addEventListener("click", async () => {
      const input = document.getElementById("affRefInput");
      const errEl = document.getElementById("affLinkError");
      const code = (input ? input.value : "").trim();
      if (errEl) errEl.classList.add("hidden");
      if (!code) {
        if (errEl) { errEl.textContent = "Vui lòng nhập mã giới thiệu."; errEl.classList.remove("hidden"); }
        return;
      }
      const uid = (typeof getUserId === "function") ? getUserId() : "guest";
      linkBtn.disabled = true;
      try {
        const res = await fetch("/api/referral/" + encodeURIComponent(uid) + "/link", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code })
        });
        const data = await res.json();
        if (data.success) {
          localStorage.removeItem(REF_STORAGE_KEY);
          if (typeof showToast === "function") showToast("✅ Đã liên kết mã giới thiệu thành công!");
          window.loadReferral();
        } else {
          if (errEl) { errEl.textContent = data.error || "Không thể liên kết."; errEl.classList.remove("hidden"); }
        }
      } catch (e) {
        if (errEl) { errEl.textContent = "Lỗi kết nối, vui lòng thử lại."; errEl.classList.remove("hidden"); }
      } finally {
        linkBtn.disabled = false;
      }
    });
  }

  // Tab switching
  document.querySelectorAll(".aff-tab").forEach(tab => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".aff-tab").forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      const which = tab.dataset.tab;
      document.getElementById("affPanelReferred").classList.toggle("hidden", which !== "referred");
      document.getElementById("affPanelHistory").classList.toggle("hidden", which !== "history");
    });
  });
});

// ── Rút tiền về ngân hàng ───────────────────────────────────────────────────────
function renderWithdraw(d) {
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set("affWdAvail", fmtCoins(d.withdrawable || 0));
  set("affWdMin", (d.config && d.config.minWithdraw != null) ? d.config.minWithdraw : 80);
  // Ghi chú mức thưởng giới thiệu (admin chỉnh được)
  const bonusNote = document.getElementById("affBonusNote");
  if (bonusNote && d.config) {
    bonusNote.innerHTML = "🎁 Giới thiệu 1 người nạp Coin lần đầu = <b>" + (d.config.referralBonus != null ? d.config.referralBonus : 1.5) + " xu</b>";
  }
  const maxBanks = (d.config && d.config.maxBanks) || 3;
  const banks = d.bankAccounts || [];

  // Danh sách tài khoản ngân hàng
  const list = document.getElementById("bankList");
  if (list) {
    list.innerHTML = banks.length ? banks.map((b, i) => `
      <div class="aff-row" style="margin-bottom:8px">
        <div class="aff-row-left">
          <div class="aff-row-av">🏦</div>
          <div><div class="aff-row-name">${escapeHtml(b.bankName)} — ${escapeHtml(b.accountNumber)}</div>
          <div class="aff-row-date">${escapeHtml(b.accountHolder)}</div></div>
        </div>
        <button class="aff-copy-btn bank-del" data-idx="${i}" style="background:rgba(239,68,68,.15);border-color:rgba(239,68,68,.4)">🗑 Xoá</button>
      </div>`).join("") : '<p class="aff-row-date" style="margin-bottom:8px">Chưa có tài khoản nào.</p>';
  }
  // Ẩn form thêm khi đã đủ tối đa
  const addBox = document.getElementById("bankAddBox");
  if (addBox) addBox.style.display = banks.length >= maxBanks ? "none" : "block";

  // Select tài khoản để rút
  const sel = document.getElementById("wdBank");
  if (sel) {
    sel.innerHTML = banks.length
      ? banks.map((b, i) => `<option value="${i}">${escapeHtml(b.bankName)} - ${escapeHtml(b.accountNumber)}</option>`).join("")
      : '<option value="">— Chưa có tài khoản, hãy thêm bên trái —</option>';
  }

  // Lịch sử rút
  const hist = document.getElementById("wdHistory");
  if (hist) {
    const wds = d.withdrawals || [];
    const badge = (s) => s === "approved" ? '<span style="color:#10b981">✅ Đã chi</span>'
      : s === "rejected" ? '<span style="color:#ef4444">❌ Từ chối</span>'
      : '<span style="color:#f59e0b">⏳ Đang chờ</span>';
    hist.innerHTML = wds.length ? wds.map(w => `
      <div class="aff-row" style="margin-bottom:8px">
        <div class="aff-row-left"><div class="aff-row-av">💸</div>
          <div><div class="aff-row-name">${fmtCoins(w.amount)} XU → ${escapeHtml(w.bank.bankName)}</div>
          <div class="aff-row-date">${fmtDate(w.createdAt)} • ${badge(w.status)}</div></div>
        </div></div>`).join("") : '<p class="aff-row-date">Chưa có yêu cầu rút nào.</p>';
  }
}

function uidOrGuest() { return (typeof getUserId === "function") ? getUserId() : "guest"; }

document.addEventListener("DOMContentLoaded", () => {
  // Thêm tài khoản ngân hàng
  const addBtn = document.getElementById("bankAddBtn");
  if (addBtn) addBtn.addEventListener("click", async () => {
    const err = document.getElementById("bankError");
    const bankName = document.getElementById("bankName").value.trim();
    const accountNumber = document.getElementById("bankNumber").value.trim();
    const accountHolder = document.getElementById("bankHolder").value.trim();
    if (err) err.classList.add("hidden");
    if (!bankName || !accountNumber || !accountHolder) {
      if (err) { err.textContent = "Vui lòng nhập đủ thông tin."; err.classList.remove("hidden"); } return;
    }
    try {
      const r = await fetch("/api/referral/" + encodeURIComponent(uidOrGuest()) + "/banks", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bankName, accountNumber, accountHolder }) });
      const data = await r.json();
      if (data.success) {
        document.getElementById("bankName").value = "";
        document.getElementById("bankNumber").value = "";
        document.getElementById("bankHolder").value = "";
        window.loadReferral();
      } else if (err) { err.textContent = data.error; err.classList.remove("hidden"); }
    } catch (e) { if (err) { err.textContent = "Lỗi kết nối."; err.classList.remove("hidden"); } }
  });

  // Xoá tài khoản (delegation)
  const list = document.getElementById("bankList");
  if (list) list.addEventListener("click", async (e) => {
    const btn = e.target.closest(".bank-del"); if (!btn) return;
    if (!confirm("Xoá tài khoản ngân hàng này?")) return;
    await fetch("/api/referral/" + encodeURIComponent(uidOrGuest()) + "/banks/" + btn.dataset.idx, { method: "DELETE" });
    window.loadReferral();
  });

  // Gửi yêu cầu rút
  const wdBtn = document.getElementById("wdSubmitBtn");
  if (wdBtn) wdBtn.addEventListener("click", async () => {
    const err = document.getElementById("wdError");
    if (err) err.classList.add("hidden");
    const amount = parseInt(document.getElementById("wdAmount").value, 10);
    const bankIndex = parseInt(document.getElementById("wdBank").value, 10);
    if (!amount || amount <= 0) { if (err){err.textContent="Nhập số XU cần rút.";err.classList.remove("hidden");} return; }
    if (isNaN(bankIndex)) { if (err){err.textContent="Hãy thêm & chọn tài khoản ngân hàng.";err.classList.remove("hidden");} return; }
    try {
      const r = await fetch("/api/referral/" + encodeURIComponent(uidOrGuest()) + "/withdraw", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount, bankIndex }) });
      const data = await r.json();
      if (data.success) {
        document.getElementById("wdAmount").value = "";
        alert("✅ Đã gửi yêu cầu rút " + amount + " XU. Vui lòng chờ admin duyệt.");
        window.loadReferral();
      } else if (err) { err.textContent = data.error; err.classList.remove("hidden"); }
    } catch (e) { if (err) { err.textContent = "Lỗi kết nối."; err.classList.remove("hidden"); } }
  });
});
