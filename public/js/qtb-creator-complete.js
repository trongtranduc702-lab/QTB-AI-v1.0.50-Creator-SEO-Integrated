(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const projectKey = 'qtb_creator_unified_project_v320';
  const statusLabel = (value) => ({queued:'Đang chờ',running:'Đang render',completed:'Hoàn tất',failed:'Lỗi',cancelled:'Đã hủy'}[value] || value || '—');
  const priorityLabel = (value) => ({high:'Cao',normal:'Thường',low:'Thấp'}[value] || 'Thường');
  const fmtDate = (value) => value ? new Date(Number(value)).toLocaleString('vi-VN') : '—';
  const fmtMb = (value) => Number(value) > 0 ? `${(Number(value) / 1024 / 1024).toFixed(1)} MB` : '';
  const uid = (prefix = 'id') => `${prefix}-${(globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`).replace(/[^a-zA-Z0-9_-]/g,'')}`;
  const core = () => window.QTBCreatorCore || null;
  const unified = () => window.QTBCreatorUnified || null;

  let queueRefreshTimer = 0;
  let queueState = null;
  let queueJobs = [];
  let runningJobs = [];
  let projects = [];
  let projectFilter = '';
  let templatePresets = [];
  let templatePresetTemplateId = '';
  let templateLoadSequence = 0;
  let activePanel = 'qtbTimelinePanel';

  async function api(url, options = {}) {
    const init = {...options};
    if (init.json !== undefined) {
      init.method = init.method || 'POST';
      init.headers = {...(init.headers || {}), 'Content-Type':'application/json'};
      init.body = JSON.stringify(init.json);
      delete init.json;
    }
    const response = await fetch(url, {cache:'no-store', ...init});
    let data = null;
    try { data = await response.json(); } catch (_) { data = null; }
    if (!response.ok || data?.success === false) throw new Error(data?.error || `HTTP ${response.status}`);
    return data || {success:true};
  }

  function flash(box, text, type = 'ok') {
    const el = typeof box === 'string' ? $(box) : box;
    if (!el) return;
    el.textContent = text;
    el.className = `v400-inline-msg ${type}`;
    clearTimeout(el._qtbTimer);
    el._qtbTimer = setTimeout(() => { if (el.textContent === text) el.textContent = ''; }, 5000);
  }

  function installTabHooks() {
    document.querySelectorAll('.qtb-creator-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        activePanel = btn.dataset.target || activePanel;
        if (activePanel === 'qtbQueuePanel') loadQueue();
        if (activePanel === 'qtbProjectsPanel') loadProjects();
        if (activePanel === 'qtbTemplateStudioPanel') loadTemplateStudio();
      });
    });
    window.addEventListener('qtb:creator-render-update', () => {
      if (activePanel === 'qtbQueuePanel') loadQueue(false);
    });
    window.addEventListener('qtb:template-selected', loadTemplateStudio);
    window.addEventListener('qtb:template-contract-ready', loadTemplateStudio);
  }

  // ---------------------------------------------------------------------------
  // Template Studio: only exposes fields that the template contract says are editable.
  // Locked font/color/layout/motion remain locked so Studio preview cannot lie about final render.
  // ---------------------------------------------------------------------------
  async function loadTemplateStudio() {
    const box = $('qtbTemplateStudio');
    const c = core();
    if (!box || !c) return;
    const sequence = ++templateLoadSequence;
    const templateId = c.currentTemplateId?.() || '';
    const contract = c.state?.templateContract || null;
    if (!templateId || !contract) {
      templatePresets = [];
      templatePresetTemplateId = '';
      box.innerHTML = `<div class="v400-empty"><b>Chưa chọn template dựng thật</b><span>Chọn một mẫu có nhãn <strong>TẠO ĐƯỢC</strong> ở thư viện phía trên. Template Studio sẽ mở đúng các trường mà renderer cho phép thay, còn bố cục/màu/font/motion bị khóa sẽ giữ nguyên như mẫu.</span></div>`;
      return;
    }
    templatePresetTemplateId = templateId;
    try {
      const d = await api(`/api/video60/template-presets?projectId=${encodeURIComponent(unified()?.projectId || '')}&templateId=${encodeURIComponent(templateId)}`);
      if (sequence !== templateLoadSequence || templatePresetTemplateId !== templateId || c.state?.templateContract?.id !== contract.id) return;
      templatePresets = Array.isArray(d.presets) ? d.presets : [];
    } catch (_) { if(sequence !== templateLoadSequence)return;templatePresets = []; }
    renderTemplateStudio();
  }

  function templateFieldMarkup(contract, data) {
    return (contract.globalFields || []).map((field) => {
      const value = data?.[field.key] ?? field.defaultValue ?? '';
      const max = Math.max(1, Number(field.maxLength || 120));
      return `<label class="v400-field"><span>${esc(field.label)} <em data-field-count>${String(value).length}/${max} ký tự</em></span><input data-v400-template-field="${esc(field.key)}" maxlength="${max}" value="${esc(value)}"></label>`;
    }).join('');
  }

  function renderTemplateStudio() {
    const box = $('qtbTemplateStudio');
    const c = core();
    const contract = c?.state?.templateContract;
    if (!box || !c || !contract) return;
    const data = c.state.templateData || {};
    box.innerHTML = `
      <div class="v400-studio-grid">
        <div class="v400-studio-preview">
          <div class="v400-section-head"><div><b>${esc(contract.name)}</b><span>${esc(contract.description || 'Template dựng thật')}</span></div><span class="qtb-badge ok">V${esc(contract.version)}</span></div>
          <video src="${esc(contract.previewFile || '')}" muted loop playsinline controls preload="none"></video><p class="qtb-note">Video mẫu minh họa. Bấm “Tạo bản thử” để xem video với nội dung của bạn.</p>
          <div class="v400-lock-list">${(contract.lockedFeatures || []).map((item) => `<span>🔒 ${esc(item)}</span>`).join('')}</div>
        </div>
        <div class="v400-studio-editor">
          <div class="v400-section-head"><div><b>Sửa nội dung của mẫu</b><span>1. Sửa chữ → 2. Áp dụng → 3. Tạo bản thử.</span></div></div>
          <div class="v400-field-grid">${templateFieldMarkup(contract, data)}</div>
          <div class="v400-toolbar">
            <button class="v60-btn primary" id="v400TemplateApply" type="button">Áp dụng</button>
            <button class="v60-btn" id="v400TemplateReset" type="button">Đặt lại mẫu</button>
            <button class="v60-btn" id="v400TemplateTest" type="button">Tạo bản thử</button>
          </div>
          <div class="v400-divider"></div>
          <div class="v400-section-head"><div><b>Bản nội dung đã lưu</b><span>Đặt tên để dùng lại nội dung trong dự án này.</span></div></div>
          <div class="v400-preset-save"><input id="v400PresetName" aria-label="Tên bản nội dung" maxlength="100" placeholder="Tên preset, ví dụ: Bản tin công nghệ"><button class="v60-btn" id="v400SavePreset" type="button">+ Lưu preset</button></div>
          <div class="v400-inline-msg" id="v400TemplateMsg" role="status" aria-live="polite"></div>
          <div class="v400-preset-list">${templatePresets.length ? templatePresets.map((p) => `<div class="v400-preset-row"><div><b>${esc(p.name)}</b><span>${fmtDate(p.updatedAt || p.createdAt)}</span></div><div><button class="qtb-mini-btn" data-preset-apply="${esc(p.id)}">Dùng</button><button class="qtb-mini-btn" data-preset-delete="${esc(p.id)}">Xóa</button></div></div>`).join('') : '<div class="qtb-note">Chưa có preset cho mẫu này.</div>'}</div>
        </div>
      </div>`;
    box.querySelectorAll('[data-v400-template-field]').forEach(input=>input.addEventListener('input',()=>{
      const counter=input.closest('label')?.querySelector('[data-field-count]');if(counter)counter.textContent=`${input.value.length}/${input.maxLength} ký tự`;
      flash('v400TemplateMsg','Có thay đổi chưa áp dụng. Bấm Áp dụng để dùng nội dung mới.');
    }));
    $('v400TemplateApply').onclick = () => applyTemplateStudio(true);
    $('v400TemplateReset').onclick = () => {
      if(!confirm('Đặt lại nội dung về mẫu gốc? Nội dung đang sửa sẽ được thay thế.'))return;
      c.state.templateData = Object.fromEntries((contract.globalFields || []).map((f) => [f.key, String(f.defaultValue || '')]));
      c.state.templateDataDirty = {};
      persistTemplateData(contract.id, c.state.templateData);
      c.renderTemplateContract?.(); c.updateTemplatePreview?.(); unified()?.commit?.('template-reset');
      renderTemplateStudio(); flash('v400TemplateMsg', 'Đã trả nội dung template về mặc định.');
    };
    $('v400TemplateTest').onclick = () => {
      applyTemplateStudio(true);
      const btn = $('quickTemplateBtn');
      if (!btn) return flash('v400TemplateMsg', 'Không tìm thấy nút test template.', 'bad');
      btn.click();
      $('renderJobCenter')?.scrollIntoView({behavior:'smooth', block:'center'});
    };
    $('v400SavePreset').onclick = saveTemplatePreset;
    box.querySelectorAll('[data-preset-apply]').forEach((btn) => btn.onclick = () => applyTemplatePreset(btn.dataset.presetApply));
    box.querySelectorAll('[data-preset-delete]').forEach((btn) => btn.onclick = () => deleteTemplatePreset(btn.dataset.presetDelete));
  }

  function persistTemplateData(templateId, data) {
    try { localStorage.setItem(`qtb.video60.templateData.${templateId}`, JSON.stringify(data)); } catch (_) {}
  }

  function applyTemplateStudio(commit = false) {
    const c = core();
    const contract = c?.state?.templateContract;
    if (!c || !contract) return;
    const next = {...(c.state.templateData || {})};
    document.querySelectorAll('[data-v400-template-field]').forEach((input) => { next[input.dataset.v400TemplateField] = input.value; });
    c.state.templateData = next;
    c.state.templateDataDirty = Object.fromEntries(Object.keys(next).map((key) => [key, true]));
    persistTemplateData(contract.id, next);
    c.renderTemplateContract?.(); c.updateTemplatePreview?.();
    if (commit) unified()?.commit?.('template-studio');
    if(commit)flash('v400TemplateMsg','Đã áp dụng nội dung. Bạn có thể tạo bản thử.');
  }

  async function saveTemplatePreset() {
    const c = core();
    const contract = c?.state?.templateContract;
    if (!c || !contract) return;
    applyTemplateStudio(false);
    const name = String($('v400PresetName')?.value || '').trim();
    if (!name) return flash('v400TemplateMsg', 'Nhập tên preset trước.', 'bad');
    try {
      await api('/api/video60/template-presets', {json:{projectId:unified()?.projectId || null, templateId:contract.id, name, data:c.state.templateData, style:c.mergedStyle?.() || {}}});
      unified()?.commit?.('template-preset-save');
      await loadTemplateStudio();
      flash('v400TemplateMsg', 'Đã lưu preset template.');
    } catch (e) { flash('v400TemplateMsg', e.message, 'bad'); }
  }

  async function applyTemplatePreset(presetId) {
    const preset = templatePresets.find((x) => x.id === presetId);
    const c = core();
    if (!preset || !c?.state?.templateContract) return;
    c.state.templateData = {...(preset.data || {})};
    c.state.templateDataDirty = Object.fromEntries(Object.keys(c.state.templateData).map((key) => [key, true]));
    if (preset.style && typeof preset.style === 'object') c.state.style = {...(c.state.style || {}), ...preset.style};
    persistTemplateData(c.state.templateContract.id, c.state.templateData);
    c.renderTemplateContract?.(); c.updateTemplatePreview?.(); unified()?.commit?.('template-preset-apply');
    renderTemplateStudio(); flash('v400TemplateMsg', `Đã dùng preset “${preset.name}”.`);
  }

  async function deleteTemplatePreset(presetId) {
    if (!confirm('Xóa preset template này?')) return;
    try { await api(`/api/video60/template-presets/${encodeURIComponent(presetId)}`, {method:'DELETE'}); await loadTemplateStudio(); }
    catch (e) { alert(e.message); }
  }

  // ---------------------------------------------------------------------------
  // Render Queue
  // ---------------------------------------------------------------------------
  async function loadQueue(schedule = true) {
    clearTimeout(queueRefreshTimer);
    const box = $('qtbRenderQueue');
    if (!box) return;
    try {
      const [q, all] = await Promise.all([
        api('/api/video60/render-queue'),
        api('/api/video60/render-jobs?limit=50'),
      ]);
      queueState = q.queue || all.queue || null;
      queueJobs = Array.isArray(q.jobs) ? q.jobs : [];
      runningJobs = Array.isArray(all.jobs) ? all.jobs.filter((job) => job.status === 'running') : [];
      renderQueue();
      if (schedule && (queueJobs.length || runningJobs.length)) queueRefreshTimer = setTimeout(() => loadQueue(true), 1400);
    } catch (e) {
      box.innerHTML = `<div class="v400-empty bad"><b>Không đọc được hàng chờ</b><span>${esc(e.message)}</span></div>`;
    }
  }

  function renderQueue() {
    const box = $('qtbRenderQueue');
    if (!box) return;
    const q = queueState || {active:0,queued:0,concurrency:1,maxConcurrency:3,paused:false};
    box.innerHTML = `
      <div class="v400-queue-head">
        <div class="v400-kpis">
          <div><b>${Number(q.active || 0)}</b><span>Đang chạy${Number(q.recovered || 0) ? ` · ${Number(q.recovered)} phục hồi` : ''}</span></div>
          <div><b>${Number(q.queued || 0)}</b><span>Đang chờ</span></div>
          <div><b>${Number(q.concurrency || 1)}</b><span>Song song</span></div>
          <div><b>${q.paused ? 'PAUSE' : 'LIVE'}</b><span>Trạng thái</span></div>
        </div>
        <div class="v400-queue-controls">
          <button class="v60-btn ${q.paused ? 'success' : ''}" id="v400QueueToggle" type="button">${q.paused ? '▶ Tiếp tục hàng chờ' : 'Ⅱ Tạm dừng hàng chờ'}</button>
          <label>Concurrency <select id="v400Concurrency">${Array.from({length:Number(q.maxConcurrency || 3)},(_,i)=>i+1).map((n)=>`<option value="${n}" ${Number(q.concurrency)===n?'selected':''}>${n}</option>`).join('')}</select></label>
          <button class="v60-btn" id="v400QueueRefresh" type="button">↻ Làm mới</button>
          <button class="v60-btn danger" id="v400CancelQueued" type="button" ${queueJobs.length?'':'disabled'}>Hủy tất cả đang chờ</button>
        </div>
      </div>
      <div class="v400-inline-msg" id="v400QueueMsg"></div>
      ${runningJobs.length ? `<div class="v400-subhead"><b>Đang render</b><span>${runningJobs.length} worker đang hoạt động</span></div><div class="v400-job-list">${runningJobs.map((job)=>queueJobMarkup(job, true)).join('')}</div>` : ''}
      <div class="v400-subhead"><b>Hàng chờ</b><span>${queueJobs.length ? 'Kéo ưu tiên bằng nút lên/xuống hoặc đổi mức ưu tiên.' : 'Không có job đang chờ.'}</span></div>
      <div class="v400-job-list">${queueJobs.length ? queueJobs.map((job, index)=>queueJobMarkup(job, false, index + 1)).join('') : '<div class="v400-empty compact"><span>Hàng chờ đang trống. Batch render sẽ xếp nhiều job vào đây cùng lúc.</span></div>'}</div>`;

    $('v400QueueToggle').onclick = async () => {
      try { await api(`/api/video60/render-queue/${q.paused ? 'resume' : 'pause'}`, {method:'POST'}); await loadQueue(); }
      catch (e) { flash('v400QueueMsg', e.message, 'bad'); }
    };
    $('v400Concurrency').onchange = async (event) => {
      try { await api('/api/video60/render-queue/concurrency', {json:{concurrency:Number(event.target.value)}}); await loadQueue(); }
      catch (e) { flash('v400QueueMsg', e.message, 'bad'); }
    };
    $('v400QueueRefresh').onclick = () => loadQueue();
    $('v400CancelQueued').onclick = async () => {
      if (!queueJobs.length || !confirm(`Hủy ${queueJobs.length} job đang chờ?`)) return;
      $('v400CancelQueued').disabled = true;
      const pending = queueJobs.slice();
      const total = pending.length;
      let done = 0;
      for (const job of pending) {
        try { await api(`/api/video60/render-job/${encodeURIComponent(job.id)}/cancel`, {method:'POST'}); done += 1; } catch (_) {}
      }
      await loadQueue(); flash('v400QueueMsg', `Đã hủy ${done}/${total} job đang chờ.`);
    };
    bindQueueActions(box);
  }

  function queueJobMarkup(job, running = false, position = null) {
    const pct = Math.max(0, Math.min(100, Number(job.progress || 0)));
    const title = job.label || job.sourceName || 'Creator render';
    const meta = [position ? `#${position}` : '', job.templateId || 'Free-style', job.ratio || '', job.exportPreset || '', fmtDate(job.createdAt)].filter(Boolean).join(' · ');
    return `<div class="v400-queue-job ${running?'running':''}" data-job-id="${esc(job.id)}">
      <div class="v400-job-main"><div class="v400-job-title"><span class="qtb-badge ${running?'ok':'warn'}">${running ? esc(job.stage || 'RUN') : `#${position}`}</span><div><b>${esc(title)}</b><span>${esc(meta)}</span></div><strong>${pct}%</strong></div><div class="v400-job-progress"><i style="width:${pct}%"></i></div></div>
      <div class="v400-job-tools">
        ${!running ? `<select data-job-priority="${esc(job.id)}"><option value="high" ${job.priority==='high'?'selected':''}>Ưu tiên cao</option><option value="normal" ${!job.priority||job.priority==='normal'?'selected':''}>Bình thường</option><option value="low" ${job.priority==='low'?'selected':''}>Ưu tiên thấp</option></select><button class="qtb-mini-btn" data-job-move="top" title="Lên đầu">⇈</button><button class="qtb-mini-btn" data-job-move="up" title="Lên một">↑</button><button class="qtb-mini-btn" data-job-move="down" title="Xuống một">↓</button><button class="qtb-mini-btn" data-job-move="bottom" title="Xuống cuối">⇊</button>` : ''}
        <button class="qtb-mini-btn" data-job-track="${esc(job.id)}">Theo dõi</button>
        <button class="qtb-mini-btn danger" data-job-cancel="${esc(job.id)}">Hủy</button>
      </div>
    </div>`;
  }

  function bindQueueActions(box) {
    box.querySelectorAll('[data-job-track]').forEach((btn) => btn.onclick = () => core()?.attachRenderJob?.(btn.dataset.jobTrack));
    box.querySelectorAll('[data-job-cancel]').forEach((btn) => btn.onclick = async () => {
      try { await api(`/api/video60/render-job/${encodeURIComponent(btn.dataset.jobCancel)}/cancel`, {method:'POST'}); await loadQueue(); }
      catch (e) { flash('v400QueueMsg', e.message, 'bad'); }
    });
    box.querySelectorAll('[data-job-priority]').forEach((select) => select.onchange = async () => {
      try { await api(`/api/video60/render-job/${encodeURIComponent(select.dataset.jobPriority)}/priority`, {json:{priority:select.value}}); await loadQueue(); }
      catch (e) { flash('v400QueueMsg', e.message, 'bad'); }
    });
    box.querySelectorAll('[data-job-move]').forEach((btn) => btn.onclick = async () => {
      const row = btn.closest('[data-job-id]');
      if (!row) return;
      try { await api(`/api/video60/render-job/${encodeURIComponent(row.dataset.jobId)}/move`, {json:{direction:btn.dataset.jobMove}}); await loadQueue(); }
      catch (e) { flash('v400QueueMsg', e.message, 'bad'); }
    });
  }

  // ---------------------------------------------------------------------------
  // Projects Library
  // ---------------------------------------------------------------------------
  async function loadProjects() {
    const box = $('qtbProjects');
    if (!box) return;
    try { const d = await api('/api/video60/projects?limit=100'); projects = Array.isArray(d.projects) ? d.projects : []; renderProjects(); }
    catch (e) { box.innerHTML = `<div class="v400-empty bad"><b>Không đọc được Projects</b><span>${esc(e.message)}</span></div>`; }
  }

  function renderProjects() {
    const box = $('qtbProjects');
    const u = unified();
    if (!box || !u) return;
    const currentId = u.projectId;
    const currentName = u.getProjectName?.() || projects.find((p)=>p.projectId===currentId)?.name || 'Creator Project';
    const needle = projectFilter.trim().toLowerCase();
    const rows = projects.filter((p) => !needle || `${p.name} ${p.article} ${p.templateId || ''}`.toLowerCase().includes(needle));
    box.innerHTML = `
      <div class="v400-project-head">
        <div><span class="v400-eyebrow">PROJECT HIỆN TẠI</span><div class="v400-project-name"><input id="v400CurrentProjectName" maxlength="120" value="${esc(currentName)}"><button class="v60-btn primary" id="v400RenameCurrent" type="button">Lưu tên</button></div><code>${esc(currentId)}</code></div>
        <div class="v400-toolbar no-margin"><button class="v60-btn" id="v400NewProject" type="button">＋ Project mới</button><button class="v60-btn" id="v400ExportProject" type="button">Xuất JSON</button><label class="v60-btn v400-file-btn">Nhập JSON<input id="v400ImportProject" type="file" accept="application/json,.json"></label></div>
      </div>
      <div class="v400-inline-msg" id="v400ProjectMsg"></div>
      <div class="v400-project-search"><input id="v400ProjectSearch" placeholder="Tìm project…" value="${esc(projectFilter)}"><span>${rows.length}/${projects.length} project</span></div>
      <div class="v400-project-list">${rows.length ? rows.map((p) => projectMarkup(p, currentId)).join('') : '<div class="v400-empty compact"><span>Chưa có project phù hợp. Autosave sẽ tạo project sau khi bạn bắt đầu chỉnh Creator.</span></div>'}</div>`;
    $('v400CurrentProjectName').onkeydown = (e) => { if (e.key === 'Enter') $('v400RenameCurrent').click(); };
    $('v400RenameCurrent').onclick = () => renameCurrentProject();
    $('v400NewProject').onclick = () => switchProject(uid('local'));
    $('v400ExportProject').onclick = () => exportProject(currentId);
    $('v400ImportProject').onchange = (e) => importProject(e.target.files?.[0]);
    $('v400ProjectSearch').oninput = (e) => { projectFilter = e.target.value; renderProjects(); $('v400ProjectSearch')?.focus(); };
    box.querySelectorAll('[data-project-open]').forEach((btn) => btn.onclick = () => switchProject(btn.dataset.projectOpen));
    box.querySelectorAll('[data-project-duplicate]').forEach((btn) => btn.onclick = () => duplicateProject(btn.dataset.projectDuplicate));
    box.querySelectorAll('[data-project-delete]').forEach((btn) => btn.onclick = () => deleteProject(btn.dataset.projectDelete));
    box.querySelectorAll('[data-project-export]').forEach((btn) => btn.onclick = () => exportProject(btn.dataset.projectExport));
  }

  function projectMarkup(project, currentId) {
    const current = project.projectId === currentId;
    const meta = [`V${project.revision || 0}`, `${project.sceneCount || 0} cảnh`, project.ratio || '9:16', project.templateId || 'Free-style', fmtDate(project.updatedAt)].join(' · ');
    return `<div class="v400-project-row ${current?'current':''}"><div><div class="v400-project-row-title"><b>${esc(project.name || 'Creator Project')}</b>${current?'<span class="qtb-badge ok">ĐANG MỞ</span>':''}</div><span>${esc(meta)}</span>${project.article?`<p>${esc(project.article)}</p>`:''}</div><div class="v400-project-actions">${current?'':`<button class="qtb-mini-btn" data-project-open="${esc(project.projectId)}">Mở</button>`}<button class="qtb-mini-btn" data-project-duplicate="${esc(project.projectId)}">Nhân bản</button><button class="qtb-mini-btn" data-project-export="${esc(project.projectId)}">JSON</button><button class="qtb-mini-btn danger" data-project-delete="${esc(project.projectId)}">Xóa</button></div></div>`;
  }

  async function renameCurrentProject() {
    const u = unified();
    const name = String($('v400CurrentProjectName')?.value || '').trim();
    if (!u || !name) return flash('v400ProjectMsg', 'Tên project không được để trống.', 'bad');
    u.setProjectName?.(name);
    try {await u.flush();await loadProjects();flash('v400ProjectMsg','Đã lưu tên và dự án.')}catch(e){flash('v400ProjectMsg',e.message,'bad')}
  }

  async function switchProject(projectId,{skipSave=false}={}) {
    if(!projectId)return;if(!skipSave&&!await unified()?.beforeNavigate?.())return;
    try{localStorage.setItem(projectKey,projectId)}catch(_){}
    const url=new URL(location.href);url.searchParams.set('project',projectId);location.assign(url);
  }

  async function duplicateProject(projectId) {
    try {
      if(projectId===unified()?.projectId)await unified().flush();
      const d = await api(`/api/video60/project/${encodeURIComponent(projectId)}/duplicate`, {json:{}});
      await loadProjects();
      flash('v400ProjectMsg', `Đã nhân bản “${d.name || 'project'}”.`);
    } catch (e) { flash('v400ProjectMsg', e.message, 'bad'); }
  }

  async function deleteProject(projectId) {
    if (!confirm('Xóa dự án cùng video nguồn, B-roll và thư viện riêng của dự án? Bản xuất cũ vẫn ở Video Library cho tới khi bạn dọn.')) return;
    try {
      if(projectId===unified()?.projectId&&!await unified().beforeNavigate())return;
      await api(`/api/video60/project/${encodeURIComponent(projectId)}`, {method:'DELETE'});
      if (projectId === unified()?.projectId) {await window.QTBCreatorPersistence.forget();return switchProject(uid('local'),{skipSave:true});}
      await loadProjects(); flash('v400ProjectMsg', 'Đã xóa project.');
    } catch (e) { flash('v400ProjectMsg', e.message, 'bad'); }
  }

  async function exportProject(projectId) {
    try {
      if(projectId===unified()?.projectId)await unified().flush();
      const data = await api(`/api/video60/project/${encodeURIComponent(projectId)}`);
      const blob = new Blob([JSON.stringify(data, null, 2)], {type:'application/json'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `${String(data.name || 'qtb-project').replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-|-$/g,'') || 'qtb-project'}.json`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url), 1000);
    } catch (e) { flash('v400ProjectMsg', e.message, 'bad'); }
  }

  async function importProject(file) {
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('File project lớn hơn 2 MB.');
      const parsed = JSON.parse(await file.text());
      const snapshot = parsed.snapshot || parsed;
      if (!snapshot || typeof snapshot !== 'object' || !snapshot.data) throw new Error('JSON không có Creator snapshot hợp lệ.');
      const projectId = uid('local');
      delete snapshot.data.projectFiles;snapshot.data.mediaPending=true;
      for(const scene of snapshot.data.plan?.scenes||[]){delete scene.assetId;if(scene.useMedia){scene.useMedia=false;scene.assetIndex=-1}}
      const name = String(parsed.name || file.name.replace(/\.json$/i,'') || 'Imported Project').slice(0,120);
      await api('/api/video60/project/save', {json:{projectId, name, snapshot:{...snapshot, projectId, at:Date.now(), reason:'import'}}});
      switchProject(projectId);
    } catch (e) { flash('v400ProjectMsg', e.message, 'bad'); }
  }

  function install() {
    if (!core() || !unified()) return setTimeout(install, 80);
    installTabHooks();
    loadTemplateStudio();
    // Project/queue calls are deferred until their tabs are opened; this keeps Creator start light.
    window.QTBCreatorComplete = {loadQueue, loadProjects, loadTemplateStudio};
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();
