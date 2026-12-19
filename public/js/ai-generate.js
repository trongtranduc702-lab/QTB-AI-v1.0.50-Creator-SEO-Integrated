/**
 * QTB.AI — Modal "Tạo nội dung AI" với phần CHỌN API + CHỌN MODEL.
 *
 * Luồng:
 *  1. Người dùng bấm nút "Tạo Video/Ảnh/Âm Thanh" trên 1 card.
 *  2. openGenerateModal() mở modal, gọi /api/ai/providers?capability=<loại>
 *     để lấy danh sách API đã cấu hình → đổ vào dropdown.
 *  3. Chọn API → đổ danh sách model tương ứng → hiển thị chi phí coin theo model.
 *  4. Bấm "Tạo ngay" → submitJob(... , { provider, model, prompt, imageUrl }).
 *
 *  Nếu chưa cấu hình API thật cho loại đó → khóa tính năng và hiện thông báo bảo trì/nâng cấp.
 *
 *  Phụ thuộc: window.submitJob (dashboard.js), window.currentUser (coin-topup.js).
 */
(function () {
  // ── Chèn CSS ───────────────────────────────────────────────────────────────
  const css = `
  .gen-field{margin-bottom:18px}
  .gen-field label{display:block;font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.6px;margin-bottom:7px}
  .gen-field textarea,.gen-field input,.gen-field select{
    width:100%;background:var(--card);border:1px solid var(--border2);border-radius:10px;
    padding:11px 13px;color:var(--text);font-family:var(--font);font-size:14px;transition:border-color .2s}
  .gen-field textarea{min-height:90px;resize:vertical}
  .gen-field textarea:focus,.gen-field input:focus,.gen-field select:focus{outline:none;border-color:var(--purple)}
  .gen-field select{cursor:pointer;appearance:none;
    background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='3'><path d='M6 9l6 6 6-6'/></svg>");
    background-repeat:no-repeat;background-position:right 13px center}
  .gen-row{display:grid;grid-template-columns:1fr 1fr;gap:14px}
  @media(max-width:560px){.gen-row{grid-template-columns:1fr}}
  .gen-cost{display:flex;align-items:center;justify-content:space-between;
    background:rgba(245,158,11,.08);border:1px solid rgba(245,158,11,.2);border-radius:12px;
    padding:12px 16px;margin:4px 0 18px;font-size:13px;color:var(--muted)}
  .gen-cost b{color:var(--yellow);font-size:18px;font-weight:800}
  .gen-notice{font-size:12.5px;border-radius:10px;padding:10px 13px;margin-bottom:16px;line-height:1.5}
  .gen-notice.demo{background:rgba(34,211,238,.08);border:1px solid rgba(34,211,238,.22);color:#7dd3fc}
  .gen-notice.real{background:rgba(16,185,129,.08);border:1px solid rgba(16,185,129,.22);color:#6ee7b7}
  .gen-sub{font-size:13px;color:var(--muted);margin:-6px 0 18px}
  .gen-provider-link{font-size:11px;color:var(--violet);text-decoration:none;margin-left:6px}
  .gen-drop{border:1.5px dashed rgba(124,58,237,.45);border-radius:12px;padding:18px;text-align:center;
    cursor:pointer;transition:all .2s;background:rgba(124,58,237,.04)}
  .gen-drop:hover{border-color:var(--purple);background:rgba(124,58,237,.09)}
  .gen-drop .gd-ic{font-size:26px;margin-bottom:6px}
  .gen-drop .gd-main{font-size:13px;color:var(--text);font-weight:600}
  .gen-drop .gd-sub{font-size:11.5px;color:var(--muted);margin-top:3px}
  .gen-thumbs{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}
  .gen-thumb{position:relative;width:74px;height:74px;border-radius:10px;overflow:hidden;border:1px solid var(--border2)}
  .gen-thumb img{width:100%;height:100%;object-fit:cover;display:block}
  .gen-thumb .gt-x{position:absolute;top:3px;right:3px;width:20px;height:20px;border:none;border-radius:50%;
    background:rgba(5,5,12,.75);color:#fff;font-size:13px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center}
  .gen-or{text-align:center;font-size:11px;color:var(--dim);text-transform:uppercase;letter-spacing:1px;margin:12px 0 8px}
  `;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  // ── Chèn markup modal ────────────────────────────────────────────────────────
  const html = `
  <div class="modal-overlay" id="genModal">
    <div class="modal-box" style="max-width:560px">
      <div class="modal-head">
        <h2>✨ Tạo Nội Dung AI</h2>
        <button class="modal-close" id="genModalClose">✕</button>
      </div>
      <div class="modal-body">
        <p class="gen-sub" id="genModelTitle"></p>

        <div class="gen-notice" id="genNotice" style="display:none"></div>

        <div class="gen-field">
          <label>Mô tả / Câu lệnh (prompt)</label>
          <textarea id="genPrompt" placeholder="VD: một cô gái mặc áo dài đỏ đứng giữa vườn hoa..."></textarea>
        </div>

        <div class="gen-field" id="genImageWrap" style="display:none">
          <label>Ảnh đầu vào</label>
          <div class="gen-drop" id="genDrop">
            <div class="gd-ic">🖼️</div>
            <div class="gd-main">Bấm để chọn ảnh (hoặc kéo thả vào đây)</div>
            <div class="gd-sub">Hỗ trợ nhiều ảnh • JPG, PNG, WEBP</div>
          </div>
          <input type="file" id="genFile" accept="image/*" multiple style="display:none"/>
          <div class="gen-thumbs" id="genThumbs"></div>
          <div class="gen-or">— hoặc dán URL ảnh —</div>
          <input type="url" id="genImageUrl" placeholder="https://..."/>
        </div>

        <div class="gen-row">
          <div class="gen-field">
            <label>Chọn API <span id="genProviderLinkWrap"></span></label>
            <select id="genProvider"></select>
          </div>
          <div class="gen-field">
            <label>Chọn Model</label>
            <select id="genModel"></select>
          </div>
        </div>

        <div class="gen-cost">
          <span>Chi phí ước tính</span>
          <b><span id="genCost">0</span> Q</b>
        </div>

        <button class="btn-primary" id="genSubmit" style="width:100%">🚀 Tạo Ngay</button>
      </div>
    </div>
  </div>`;
  const wrap = document.createElement("div");
  wrap.innerHTML = html;
  document.body.appendChild(wrap.firstElementChild);

  // ── Tham chiếu phần tử ───────────────────────────────────────────────────────
  const $ = (id) => document.getElementById(id);
  const overlay   = $("genModal");
  const elTitle   = $("genModelTitle");
  const elNotice  = $("genNotice");
  const elPrompt  = $("genPrompt");
  const elImgWrap = $("genImageWrap");
  const elImgUrl  = $("genImageUrl");
  const elDrop    = $("genDrop");
  const elFile    = $("genFile");
  const elThumbs  = $("genThumbs");
  const elProv    = $("genProvider");
  const elModel   = $("genModel");
  const elCost    = $("genCost");
  const elLink    = $("genProviderLinkWrap");
  const elSubmit  = $("genSubmit");

  // ── Trạng thái phiên hiện tại ────────────────────────────────────────────────
  let ctx = { title: "", type: "video", duration: "20s", defaultCost: 10 };
  let providers = [];   // [{id,label,configured,mode,models:[{id,label,coin}]}]
  let hasReal = false;
  let uploadedFiles = []; // File[] người dùng tải lên

  // ── Xử lý tải ảnh lên ────────────────────────────────────────────────────────
  function renderThumbs() {
    elThumbs.innerHTML = "";
    uploadedFiles.forEach((file, idx) => {
      const url = URL.createObjectURL(file);
      const div = document.createElement("div");
      div.className = "gen-thumb";
      div.innerHTML = `<img src="${url}" alt=""><button class="gt-x" title="Xoá">✕</button>`;
      div.querySelector(".gt-x").addEventListener("click", () => {
        uploadedFiles.splice(idx, 1);
        renderThumbs();
      });
      elThumbs.appendChild(div);
    });
  }

  function addFiles(fileList) {
    const arr = Array.from(fileList || []).filter(f => f.type.startsWith("image/"));
    for (const f of arr) {
      if (uploadedFiles.length >= 4) { alert("Tối đa 4 ảnh."); break; }
      if (f.size > 8 * 1024 * 1024) { alert("Ảnh " + f.name + " quá lớn (tối đa 8MB)."); continue; }
      uploadedFiles.push(f);
    }
    renderThumbs();
  }

  function fileToDataURL(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }

  elDrop.addEventListener("click", () => elFile.click());
  elFile.addEventListener("change", (e) => { addFiles(e.target.files); elFile.value = ""; });
  elDrop.addEventListener("dragover", (e) => { e.preventDefault(); elDrop.style.borderColor = "var(--purple)"; });
  elDrop.addEventListener("dragleave", () => { elDrop.style.borderColor = ""; });
  elDrop.addEventListener("drop", (e) => {
    e.preventDefault(); elDrop.style.borderColor = "";
    addFiles(e.dataTransfer.files);
  });

  function closeModal() { overlay.classList.remove("open"); }
  $("genModalClose").addEventListener("click", closeModal);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) closeModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

  function currentProvider() {
    return providers.find(p => p.id === elProv.value) || null;
  }
  function currentModel() {
    const p = currentProvider();
    if (!p) return null;
    return p.models.find(m => m.id === elModel.value) || null;
  }

  function refreshModels() {
    const p = currentProvider();
    elModel.innerHTML = "";
    if (!p) return;
    p.models.forEach(m => {
      const o = document.createElement("option");
      o.value = m.id;
      o.textContent = `${m.label} — ${m.coin} Q`;
      elModel.appendChild(o);
    });
    refreshCost();
    // link tới trang hãng
    elLink.innerHTML = p.website
      ? `<a class="gen-provider-link" href="${p.website}" target="_blank" rel="noopener">↗ trang hãng</a>` : "";
  }

  function refreshCost() {
    const m = currentModel();
    elCost.textContent = m ? m.coin : ctx.defaultCost;
  }

  elProv.addEventListener("change", refreshModels);
  elModel.addEventListener("change", refreshCost);

  // ── Mở modal ─────────────────────────────────────────────────────────────────
  window.openGenerateModal = async function (title, type, duration, defaultCost) {
    const capability = type || 'video';
    if (window.QTBMaintenance && !(await window.QTBMaintenance.ensureApiReady(capability))) return;
    if (!window.currentUser) {
      alert("Vui lòng đăng nhập Gmail để sử dụng tính năng này.");
      window.location.href = "/auth/google";
      return;
    }
    ctx = { title, type: type || "video", duration: duration || "20s", defaultCost: defaultCost || 10 };
    elTitle.textContent = title;
    elPrompt.value = "";
    elImgUrl.value = "";
    uploadedFiles = [];
    if (elThumbs) elThumbs.innerHTML = "";
    elImgWrap.style.display = (ctx.type === "image" || ctx.type === "video") ? "block" : "none";
    elProv.innerHTML = "";
    elModel.innerHTML = "";
    elNotice.style.display = "none";
    elCost.textContent = ctx.defaultCost;
    overlay.classList.add("open");

    // Lấy danh sách API khả dụng cho loại job này
    try {
      const res = await fetch("/api/ai/providers?capability=" + encodeURIComponent(ctx.type));
      const data = await res.json();
      providers = data.providers || [];
      hasReal = !!data.hasReal;
    } catch (e) {
      providers = []; hasReal = false;
    }

    if (!hasReal || providers.length === 0) {
      closeModal();
      if (window.QTBMaintenance) window.QTBMaintenance.show();
      return;
    } else {
      // Chế độ THẬT
      elNotice.className = "gen-notice real";
      elNotice.style.display = "block";
      elNotice.innerHTML = "✅ Đang dùng <b>API AI thật</b>. Hãy chọn nhà cung cấp và model bên dưới.";
      elProv.disabled = false; elModel.disabled = false;
      providers.forEach(p => {
        const o = document.createElement("option");
        o.value = p.id; o.textContent = p.label;
        elProv.appendChild(o);
      });
      // gắn website để refreshModels dùng
      providers.forEach(p => { if (!p.website) p.website = ""; });
      refreshModels();
    }
  };

  // ── Gửi yêu cầu tạo ────────────────────────────────────────────────────────
  elSubmit.addEventListener("click", async () => {
    const prompt = elPrompt.value.trim();
    const imageUrl = elImgUrl.value.trim();

    if (hasReal && !prompt && ctx.type !== "audio" && uploadedFiles.length === 0 && !imageUrl) {
      alert("Vui lòng nhập mô tả (prompt) hoặc tải ảnh lên.");
      return;
    }
    if (hasReal && ctx.type === "audio" && !prompt) {
      alert("Vui lòng nhập đoạn văn bản cần đọc.");
      return;
    }

    elSubmit.disabled = true;
    elSubmit.textContent = "⏳ Đang tải ảnh & gửi...";

    // Đọc ảnh đã tải lên thành data URL để gửi cho server
    let images = [];
    try {
      images = await Promise.all(uploadedFiles.map(fileToDataURL));
    } catch (e) {
      alert("Lỗi đọc ảnh."); elSubmit.disabled = false; elSubmit.textContent = "🚀 Tạo Ngay"; return;
    }

    let ok = false;
    if (hasReal) {
      const p = currentProvider();
      const m = currentModel();
      ok = await window.submitJob(ctx.title, ctx.type, ctx.duration, m ? m.coin : ctx.defaultCost, {
        provider: p ? p.id : null,
        model: m ? m.id : null,
        prompt, imageUrl, images
      });
    } else {
      ok = await window.submitJob(ctx.title, ctx.type, ctx.duration, ctx.defaultCost, { prompt, imageUrl, images });
    }

    elSubmit.disabled = false;
    elSubmit.textContent = "🚀 Tạo Ngay";
    if (ok) closeModal();
  });
})();
