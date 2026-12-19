(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const WORKSPACE_KEY = 'qtb_active_workspace_v870';
  const PROJECT_KEY = 'qtb_creator_unified_project_v320';
  const state = {
    workspaceId: '', workspaces: [], detail: null, catalog: null, editingTemplate: null,
    projects: [], projectMetrics: {}, projectFilter: '', projectStatus: 'all', projectSort: 'updated',
    activeTab: 'projects', projectTimer: 0, projectRequest: 0, detailRequest: 0, selectedProjectIds: new Set(), campaigns: [],
  };
  const toast = (m) => { const el = $('toast'); if (!el) return; el.textContent = m; el.classList.add('show'); clearTimeout(el._timer); el._timer = setTimeout(() => el.classList.remove('show'), 2800); };
  async function j(url, opt = {}) {
    const r = await fetch(url, {cache:'no-store', ...opt, headers: {'Content-Type':'application/json', ...(opt.headers || {})}});
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.success === false) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  }
  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function fmtDate(value) { const d = new Date(value || 0); return Number.isFinite(d.getTime()) && d.getTime() > 0 ? d.toLocaleString('vi-VN') : 'Chưa cập nhật'; }
  function uid(prefix='local') { return `${prefix}-${(globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`).replace(/[^a-zA-Z0-9_-]/g,'')}`; }
  function rememberWorkspace() { try { if (state.workspaceId) localStorage.setItem(WORKSPACE_KEY, state.workspaceId); } catch (_) {} }

  async function boot() {
    bind();
    if (new URLSearchParams(location.search).get('invite')) {
      try {
        await j('/api/workspaces/invites/accept', {method:'POST', body:JSON.stringify({token:new URLSearchParams(location.search).get('invite')})});
        history.replaceState({}, '', location.pathname); toast('Đã tham gia workspace.');
      } catch (e) { toast(e.message); }
    }
    await loadWorkspaces();
  }

  function bind() {
    document.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => openTab(b.dataset.tab, b));
    $('workspaceSelect').onchange = () => { state.workspaceId = $('workspaceSelect').value; rememberWorkspace(); loadDetail(); };
    $('renameWorkspace').onclick = renameWorkspace;
    $('deleteWorkspace').onclick = deleteWorkspace;
    $('newWorkspace').onclick = async () => { const name = prompt('Tên workspace?'); if (!name) return; await j('/api/workspaces', {method:'POST', body:JSON.stringify({name})}); await loadWorkspaces(); };
    $('newCreatorProject').onclick = newCreatorProject;
    $('projectSearch').oninput = (e) => { state.projectFilter = e.target.value; renderProjects(); };
    $('projectStatusFilter').onchange = (e) => { state.projectStatus = e.target.value; renderProjects(); };
    $('projectSort').onchange = (e) => { state.projectSort = e.target.value; renderProjects(); };
    $('refreshProjects').onclick = () => loadProjects(true);
    $('selectVisibleProjects').onclick = selectVisibleProjects;
    $('clearProjectSelection').onclick = clearProjectSelection;
    $('addProjectsToCampaign').onclick = openCampaignDialog;
    $('closeProjectCost').onclick = () => $('projectCostDialog').close();
    $('confirmCampaignAttach').onclick = (e) => { e.preventDefault(); attachSelectedToCampaign(); };
    $('inviteBtn').onclick = invite;
    $('shareProjectBtn').onclick = shareProject;
    $('lockBtn').onclick = () => setLock(true);
    $('unlockBtn').onclick = () => setLock(false);
    $('commentBtn').onclick = addComment;
    $('newTemplate').onclick = () => openTemplate();
    $('saveTemplate').onclick = (e) => { e.preventDefault(); saveTemplate(); };
    $('importTemplate').onchange = importTemplate;
    $('createApiKey').onclick = createApiKey;
    $('createWebhook').onclick = createWebhook;
    document.addEventListener('visibilitychange', () => { if (!document.hidden && state.activeTab === 'projects') loadProjects(false); });
  }

  function openTab(tab, button) {
    state.activeTab = tab;
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('active', x === button));
    document.querySelectorAll('.panel').forEach((x) => x.classList.remove('active'));
    $('tab-' + tab)?.classList.add('active');
    loadTab(tab);
  }

  async function loadWorkspaces() {
    const d = await j('/api/workspaces');
    state.workspaces = d.workspaces || [];
    if (!state.workspaces.length) {
      const created = await j('/api/workspaces', {method:'POST', body:JSON.stringify({name:'Workspace của tôi'})});
      state.workspaces = [created.workspace];
    }
    $('workspaceSelect').innerHTML = state.workspaces.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
    let preferred = ''; try { preferred = localStorage.getItem(WORKSPACE_KEY) || ''; } catch (_) {}
    if (!state.workspaceId || !state.workspaces.some((x) => x.id === state.workspaceId)) state.workspaceId = state.workspaces.some((x) => x.id === preferred) ? preferred : state.workspaces[0].id;
    $('workspaceSelect').value = state.workspaceId; rememberWorkspace(); await loadDetail();
  }

  async function loadDetail() {
    clearTimeout(state.projectTimer);
    if (!state.workspaceId) return;
    const workspaceId=state.workspaceId, ticket=++state.detailRequest;
    const d = await j(`/api/workspaces/${encodeURIComponent(workspaceId)}`);
    if(workspaceId!==state.workspaceId||ticket!==state.detailRequest)return;
    state.detail = d.workspace;
    state.selectedProjectIds.clear(); renderSelection();
    $('workspaceMeta').textContent = `${state.detail.role} · ${state.detail.memberCount} thành viên · ${state.detail.slug}`;
    renderTeam();
    await loadProjects(false);
    if (state.activeTab !== 'projects') loadTab(state.activeTab);
  }

  async function loadProjects(showToast = false) {
    clearTimeout(state.projectTimer);
    if (!state.workspaceId) return;
    const workspaceId=state.workspaceId, ticket=++state.projectRequest;
    try {
      const d = await j(`/api/workspaces/${encodeURIComponent(workspaceId)}/projects?limit=160`);
      if(workspaceId!==state.workspaceId||ticket!==state.projectRequest)return;
      state.projects = Array.isArray(d.projects) ? d.projects : [];
      state.projectMetrics = d.metrics || {};
      renderProjects();
      if (showToast) toast('Đã đồng bộ Projects');
      if (state.activeTab === 'projects' && state.projects.some((p) => ['queued','running'].includes(p.status))) state.projectTimer = setTimeout(() => loadProjects(false), 2200);
    } catch (e) {
      if(workspaceId!==state.workspaceId||ticket!==state.projectRequest)return;
      if(state.activeTab==='projects'&&!document.hidden)state.projectTimer=setTimeout(()=>loadProjects(false),5000);
      $('projectList').innerHTML = `<div class="project-empty bad">${esc(e.message)}</div>`;
      if (showToast) toast(e.message);
    }
  }

  const STATUS = {
    draft: ['Draft', 'draft'], queued: ['Đang chờ', 'queued'], running: ['Đang render', 'running'], ready: ['Ready', 'ready'], failed: ['Lỗi', 'failed'], missing: ['Thiếu dữ liệu', 'missing'],
  };
  function projectStatus(p) { return STATUS[p.status] || [p.status || 'Draft', 'draft']; }
  function renderMetrics(rows) {
    const all = state.projects;
    const workspaceCredits = all.reduce((sum, x) => sum + Number(x.personalCredits?.net ?? Math.max(0, Number(x.personalCredits?.spent || 0) - Number(x.personalCredits?.refunded || 0))), 0);
    const metrics = [
      ['Tổng project', all.length, 'Tự lưu từ Creator Studio'],
      ['Đang xử lý', all.filter((x) => ['queued','running'].includes(x.status)).length, 'Queued + rendering'],
      ['Ready', all.filter((x) => x.status === 'ready').length, 'Có final render'],
      ['Credits đã dùng', workspaceCredits.toLocaleString('vi-VN'), 'Chi phí của bạn trong Workspace'],
    ];
    $('projectMetrics').innerHTML = metrics.map(([label, value, note]) => `<div class="project-metric"><strong>${value}</strong><span>${label}</span><small>${note}</small></div>`).join('');
  }
  function visibleProjectRows() {
    const fold=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase();
    const needle = fold(state.projectFilter.trim());
    let rows = state.projects.filter((p) => {
      if (state.projectStatus !== 'all' && p.status !== state.projectStatus) return false;
      if (!needle) return true;
      return fold(`${p.name} ${p.article || ''} ${p.templateId || ''} ${p.projectId}`).includes(needle);
    });
    if (state.projectSort === 'name') rows.sort((a,b) => String(a.name).localeCompare(String(b.name), 'vi'));
    else if (state.projectSort === 'status') rows.sort((a,b) => String(a.status).localeCompare(String(b.status)) || b.updatedAt - a.updatedAt);
    else rows.sort((a,b) => b.updatedAt - a.updatedAt);
    return rows;
  }
  function renderProjects() {
    state.selectedProjectIds = new Set([...state.selectedProjectIds].filter((id) => state.projects.some((p) => p.projectId === id)));
    const rows = visibleProjectRows();
    renderMetrics(rows); renderSelection();
    if (!rows.length) {
      $('projectList').innerHTML = `<div class="project-empty"><b>${state.projects.length ? 'Không có project phù hợp bộ lọc.' : 'Workspace chưa có project.'}</b><span>${state.projects.length ? 'Đổi từ khóa hoặc trạng thái để xem project khác.' : 'Mở Creator Studio và bắt đầu chỉnh; autosave sẽ đưa project vào Workspace tự động.'}</span><button class="primary" data-empty-create>+ Tạo project đầu tiên</button></div>`;
      $('projectList').querySelector('[data-empty-create]')?.addEventListener('click', newCreatorProject); return;
    }
    $('projectList').innerHTML = rows.map(projectMarkup).join('');
    bindProjectActions();
  }

  function projectMarkup(p) {
    const [label, cls] = projectStatus(p);
    const pct = Number.isFinite(Number(p.progress)) ? Math.max(0, Math.min(100, Number(p.progress))) : 0;
    const initial = esc(String(p.name || 'Q').trim().charAt(0).toUpperCase() || 'Q');
    const meta = [`V${p.revision || 0}`, `${p.sceneCount || 0} cảnh`, p.ratio || '9:16', p.templateId || 'Free-style'].join(' · ');
    const creditSpent = Number(p.personalCredits?.spent || 0);
    const creditRefunded = Number(p.personalCredits?.refunded || 0);
    const creditNet = Number(p.personalCredits?.net ?? Math.max(0, creditSpent - creditRefunded));
    const creditMeta = `<span class="project-credit" title="Chi phí QTB Credits ròng của tài khoản bạn cho project này">${creditNet.toLocaleString('vi-VN')} Credits${creditRefunded ? ` · hoàn ${creditRefunded.toLocaleString('vi-VN')}` : ''}</span>`;
    const output = p.latestJob?.outputUrl ? `<a class="project-action" href="${esc(p.latestJob.outputUrl)}" target="_blank" rel="noopener">Xem video</a>` : '';
    const publishLink = p.status === 'ready' && p.latestJob?.id ? `<a class="project-action publish" href="/publish.html?job=${encodeURIComponent(p.latestJob.id)}&project=${encodeURIComponent(p.projectId)}">Publish</a>` : '';
    const error = p.latestJob?.error ? `<small class="project-error">${esc(String(p.latestJob.error).slice(0,180))}</small>` : '';
    const progress = ['queued','running'].includes(p.status) ? `<div class="project-progress" role="progressbar" aria-label="Tiến trình xuất video" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div><small class="project-progress-text">${pct}% · ${esc(p.latestJob?.stage || label)}</small>` : '';
    const checked = state.selectedProjectIds.has(p.projectId) ? ' checked' : '';
    return `<article class="project-row${checked ? ' selected' : ''}" data-project="${esc(p.projectId)}">
      <label class="project-check" title="Chọn project"><input type="checkbox" data-project-select="${esc(p.projectId)}"${checked}><span></span></label>
      <div class="project-thumb ${cls}"><strong>${initial}</strong><span>${esc(p.ratio || '9:16')}</span></div>
      <div class="project-main"><div class="project-title"><b>${esc(p.name || 'Creator Project')}</b><span class="project-status ${cls}">${esc(label)}</span></div><p>${esc(p.article || 'Chưa có mô tả. Mở Creator Studio để tiếp tục chỉnh project.')}</p><small>${esc(meta)} · ${esc(fmtDate(p.updatedAt))} · ${creditMeta}</small>${progress}${error}</div>
      <div class="project-actions"><button class="primary" data-project-open="${esc(p.projectId)}">Mở</button><button data-project-cost="${esc(p.projectId)}">Chi phí</button>${publishLink}${output}<button data-project-rename="${esc(p.projectId)}">Đổi tên</button><button data-project-duplicate="${esc(p.projectId)}">Nhân bản</button><button data-project-unshare="${esc(p.projectId)}">Gỡ khỏi Workspace</button><button class="danger" data-project-delete="${esc(p.projectId)}">Xóa</button></div>
    </article>`;
  }

  function bindProjectActions() {
    document.querySelectorAll('[data-project-select]').forEach((b) => b.onchange = () => toggleProjectSelection(b.dataset.projectSelect, b.checked));
    document.querySelectorAll('[data-project-open]').forEach((b) => b.onclick = () => openProject(b.dataset.projectOpen));
    document.querySelectorAll('[data-project-cost]').forEach((b) => b.onclick = () => openProjectCost(b.dataset.projectCost));
    document.querySelectorAll('[data-project-rename]').forEach((b) => b.onclick = () => renameProject(b.dataset.projectRename));
    document.querySelectorAll('[data-project-duplicate]').forEach((b) => b.onclick = () => duplicateProject(b.dataset.projectDuplicate));
    document.querySelectorAll('[data-project-unshare]').forEach((b) => b.onclick = () => unshareProject(b.dataset.projectUnshare));
    document.querySelectorAll('[data-project-delete]').forEach((b) => b.onclick = () => deleteProject(b.dataset.projectDelete));
  }
  function renderSelection() {
    const count = state.selectedProjectIds.size;
    $('selectedProjectCount').textContent = `${count} project đã chọn`;
    $('projectBulkBar').classList.toggle('hidden', count === 0);
  }
  function toggleProjectSelection(projectId, checked) {
    if (checked) state.selectedProjectIds.add(projectId); else state.selectedProjectIds.delete(projectId);
    document.querySelector(`[data-project="${CSS.escape(projectId)}"]`)?.classList.toggle('selected', checked);
    renderSelection();
  }
  function selectVisibleProjects() { visibleProjectRows().forEach((p) => state.selectedProjectIds.add(p.projectId)); renderProjects(); }
  function clearProjectSelection() { state.selectedProjectIds.clear(); renderProjects(); }
  async function loadCampaignChoices() {
    const d = await j(`/api/v850/workspaces/${encodeURIComponent(state.workspaceId)}/campaigns`);
    state.campaigns = d.campaigns || [];
    $('campaignSelect').innerHTML = `<option value="">-- Chọn campaign hiện có --</option>${state.campaigns.map((c) => `<option value="${esc(c.id)}">${esc(c.title)} · ${Number(c.projectCount || 0)} project</option>`).join('')}`;
  }
  async function openCampaignDialog() {
    if (!state.selectedProjectIds.size) return toast('Hãy chọn project trước.');
    $('campaignSelectionSummary').textContent = `${state.selectedProjectIds.size} project sẽ được thêm vào campaign. Project gốc không bị di chuyển hoặc xóa.`;
    $('newCampaignTitle').value = '';
    $('campaignSelect').innerHTML = '<option value="">Đang tải campaign…</option>';
    $('campaignDialog').showModal();
    try { await loadCampaignChoices(); } catch (e) { $('campaignSelect').innerHTML = '<option value="">Không tải được campaign</option>'; toast(e.message); }
  }
  async function attachSelectedToCampaign() {
    const projectIds = [...state.selectedProjectIds];
    if (!projectIds.length) return toast('Hãy chọn project trước.');
    const newTitle = $('newCampaignTitle').value.trim();
    const campaignId = $('campaignSelect').value;
    try {
      let targetId = campaignId;
      if (newTitle) {
        const d = await j(`/api/v850/workspaces/${encodeURIComponent(state.workspaceId)}/campaigns/from-projects`, {method:'POST', body:JSON.stringify({title:newTitle, projectIds, sourceLanguage:'vi', platforms:['tiktok'], languages:['vi'], targetSeconds:60})});
        targetId = d.campaign?.id;
      } else {
        if (!campaignId) return toast('Chọn campaign hiện có hoặc nhập tên campaign mới.');
        await j(`/api/v850/workspaces/${encodeURIComponent(state.workspaceId)}/campaigns/${encodeURIComponent(campaignId)}/projects`, {method:'POST', body:JSON.stringify({projectIds})});
      }
      $('campaignDialog').close(); state.selectedProjectIds.clear(); renderProjects();
      toast(`${projectIds.length} project đã vào Campaign`);
      if (targetId && confirm('Đã thêm project. Mở Campaign ngay?')) location.href = `/content-automation.html?campaign=${encodeURIComponent(targetId)}`;
    } catch (e) { toast(e.message); }
  }

  async function openProjectCost(projectId) {
    const dialog = $('projectCostDialog');
    if (!dialog) return;
    $('projectCostTitle').textContent = 'Đang tải chi phí…';
    $('projectCostSummary').innerHTML = '<div class="project-cost-empty">Đang đọc QTB Credits ledger…</div>';
    $('projectCostEvents').innerHTML = ''; $('projectRenderCosts').innerHTML = '';
    dialog.showModal();
    try {
      const d = await j(`/api/workspaces/${encodeURIComponent(state.workspaceId)}/projects/${encodeURIComponent(projectId)}/credits`);
      const c = d.cost || {};
      $('projectCostTitle').textContent = c.projectName || 'Creator Project';
      const stats = [
        ['Đã trừ', Number(c.spentCredits || 0)],
        ['Đã hoàn', Number(c.refundedCredits || 0)],
        ['Chi phí ròng', Number(c.netSpentCredits || 0)],
        ['Final render', Number(c.renderCount || 0)],
      ];
      $('projectCostSummary').innerHTML = stats.map(([label,value],i)=>`<div><span>${esc(label)}</span><b>${value.toLocaleString('vi-VN')}${i<3?' Credits':''}</b></div>`).join('');
      const events = c.costEvents || [];
      $('projectCostEvents').innerHTML = events.length ? events.map((x)=>`<div class="project-cost-row"><div><b>${esc(x.title || x.featureLabel || 'AI task')}</b><small>${esc([x.model || x.provider || '', x.status || '', fmtDate(x.createdAt)].filter(Boolean).join(' · '))}</small></div><strong>${Number(x.netSpentCredits || 0).toLocaleString('vi-VN')} Credits${Number(x.refundedCredits||0)>0?`<small>hoàn ${Number(x.refundedCredits).toLocaleString('vi-VN')}</small>`:''}</strong></div>`).join('') : '<div class="project-cost-empty">Project này chưa có tác vụ AI nào bị trừ Credits.</div>';
      const renders = c.renders || [];
      $('projectRenderCosts').innerHTML = renders.length ? renders.map((r)=>`<div class="project-cost-row"><div><b>${esc(r.preview?'Preview render':'Final render')}</b><small>${esc([r.status || '', r.stage || '', fmtDate(r.updatedAt)].filter(Boolean).join(' · '))}</small></div><strong>${Number(r.creditCost || 0).toLocaleString('vi-VN')} Credits<small>${r.billingSource==='local'?'local / không charge':'ledger charge'}</small></strong></div>`).join('') : '<div class="project-cost-empty">Chưa có render cho project này.</div>';
    } catch (e) {
      $('projectCostTitle').textContent = 'Không tải được chi phí';
      $('projectCostSummary').innerHTML = `<div class="project-cost-empty bad">${esc(e.message)}</div>`;
    }
  }
  function openProject(projectId) { try { localStorage.setItem(PROJECT_KEY, projectId); localStorage.setItem(WORKSPACE_KEY, state.workspaceId); } catch (_) {} location.href = `/video60.html?project=${encodeURIComponent(projectId)}`; }
  function newCreatorProject() { const projectId = uid('local'); try { localStorage.setItem(PROJECT_KEY, projectId); localStorage.setItem(WORKSPACE_KEY, state.workspaceId); } catch (_) {} location.href = `/video60.html?project=${encodeURIComponent(projectId)}`; }
  async function renameProject(projectId) { const p = state.projects.find((x) => x.projectId === projectId); const name = prompt('Tên project mới?', p?.name || 'Creator Project'); if (!name?.trim()) return; try { await j(`/api/video60/project/${encodeURIComponent(projectId)}/rename`, {method:'POST', body:JSON.stringify({name:name.trim()})}); toast('Đã đổi tên project'); await loadProjects(false); } catch (e) { toast(e.message); } }
  const duplicating=new Set();
  async function duplicateProject(projectId) {
    const workspaceId=state.workspaceId,key=workspaceId+':'+projectId;
    if(duplicating.has(key))return;duplicating.add(key);
    const buttons=[...document.querySelectorAll('[data-project-duplicate]')].filter(b=>b.dataset.projectDuplicate===projectId);
    buttons.forEach(b=>{b.disabled=true;b.textContent='Đang nhân bản…'});
    try { const d=await j(`/api/video60/project/${encodeURIComponent(projectId)}/duplicate`,{method:'POST',body:JSON.stringify({workspaceId})});
      if(state.workspaceId===workspaceId){toast(`Đã nhân bản “${d.name||'project'}”`);await loadProjects(false);}
    } catch(e){toast(e.message+' · Làm mới danh sách trước khi thử lại.');}
    finally{duplicating.delete(key);buttons.forEach(b=>{b.disabled=false;b.textContent='Nhân bản'});}
  }
  async function unshareProject(projectId) { if (!confirm('Gỡ project khỏi Workspace này? File project gốc và render output không bị xóa.')) return; try { await j(`/api/workspaces/${encodeURIComponent(state.workspaceId)}/projects/${encodeURIComponent(projectId)}/share`, {method:'DELETE'}); toast('Đã gỡ khỏi Workspace'); await loadProjects(false); } catch (e) { toast(e.message); } }
  async function deleteProject(projectId) { if (!confirm('Xóa project này khỏi QTB.AI? Render output cũ không tự xóa. Thao tác này không thể hoàn tác.')) return; try { await j(`/api/video60/project/${encodeURIComponent(projectId)}`, {method:'DELETE'}); toast('Đã xóa project'); await loadProjects(false); } catch (e) { toast(e.message); } }

  function renderTeam() {
    const d = state.detail;
    $('members').innerHTML = (d.members || []).map((m) => `<div class="list-row"><div><strong>${esc(m.name || m.email || m.userId)}</strong><small>${esc(m.email || m.userId)}</small></div><div>${m.userId === d.ownerId ? '<span class="badge">OWNER</span>' : `<select data-member="${esc(m.userId)}"><option ${m.role === 'viewer' ? 'selected' : ''}>viewer</option><option ${m.role === 'editor' ? 'selected' : ''}>editor</option><option ${m.role === 'admin' ? 'selected' : ''}>admin</option></select>`}</div></div>`).join('');
    document.querySelectorAll('[data-member]').forEach((s) => s.onchange = async () => { try { await j(`/api/workspaces/${state.workspaceId}/members/${s.dataset.member}`, {method:'PATCH', body:JSON.stringify({role:s.value})}); toast('Đã đổi vai trò'); await loadDetail(); } catch (e) { toast(e.message); } });
    $('invites').innerHTML = (d.invites || []).map((x) => `<div class="list-row"><div><strong>${esc(x.email)}</strong><small>${esc(x.role)} · pending</small></div></div>`).join('');
  }

  async function renameWorkspace() { const name = prompt('Tên workspace mới?', state.detail?.name || ''); if (!name) return; try { await j(`/api/workspaces/${state.workspaceId}`, {method:'PATCH', body:JSON.stringify({name})}); toast('Đã đổi tên'); await loadWorkspaces(); } catch (e) { toast(e.message); } }
  async function deleteWorkspace() { if (!confirm('Xóa workspace và toàn bộ metadata collaboration/API/template của workspace? Project/video gốc không bị xóa.')) return; try { await j(`/api/workspaces/${state.workspaceId}`, {method:'DELETE'}); state.workspaceId = ''; toast('Đã xóa workspace'); await loadWorkspaces(); } catch (e) { toast(e.message); } }
  async function setLock(acquire) { const projectId = $('collabProjectId').value.trim(); if (!projectId) return toast('Nhập Project ID'); try { await j(`/api/workspaces/${state.workspaceId}/locks/${acquire ? 'acquire' : 'release'}`, {method:'POST', body:JSON.stringify({projectId, sceneId:$('collabSceneId').value.trim() || null})}); toast(acquire ? 'Đã lock để chỉnh sửa' : 'Đã unlock'); } catch (e) { toast(e.message); } }
  async function addComment() { const projectId = $('collabProjectId').value.trim(); if (!projectId) return toast('Nhập Project ID'); try { await j(`/api/workspaces/${state.workspaceId}/comments`, {method:'POST', body:JSON.stringify({projectId, sceneId:$('collabSceneId').value.trim() || null, text:$('commentText').value})}); $('commentText').value = ''; toast('Đã gửi bình luận'); await loadComments(); } catch (e) { toast(e.message); } }
  async function loadComments() { const projectId = $('collabProjectId').value.trim(); if (!projectId) { $('commentList').innerHTML = ''; return; } try { const q = new URLSearchParams({projectId}); if ($('collabSceneId').value.trim()) q.set('sceneId', $('collabSceneId').value.trim()); const d = await j(`/api/workspaces/${state.workspaceId}/comments?${q}`); $('commentList').innerHTML = (d.comments || []).map((c) => `<div class="list-row"><div><strong>${esc(c.userId)}</strong><small>${esc(c.text)} · ${esc(c.createdAt)}${c.resolvedAt ? ' · resolved' : ''}</small></div>${c.resolvedAt ? '' : `<button data-resolve="${c.id}">Resolve</button>`}</div>`).join('') || '<p class="hint">Chưa có bình luận.</p>'; document.querySelectorAll('[data-resolve]').forEach((b) => b.onclick = async () => { await j(`/api/workspaces/${state.workspaceId}/comments/${b.dataset.resolve}/resolve`, {method:'POST'}); await loadComments(); }); } catch (e) { toast(e.message); } }
  async function invite() { try { await j(`/api/workspaces/${state.workspaceId}/invites`, {method:'POST', body:JSON.stringify({email:$('inviteEmail').value, role:$('inviteRole').value})}); $('inviteEmail').value = ''; toast('Đã tạo lời mời'); await loadDetail(); } catch (e) { toast(e.message); } }
  async function shareProject() { const projectId = $('shareProjectId').value.trim(); if (!projectId) return toast('Nhập Project ID'); try { await j(`/api/workspaces/${state.workspaceId}/projects/${encodeURIComponent(projectId)}/share`, {method:'POST', body:JSON.stringify({permission:$('sharePermission').value})}); toast('Đã chia sẻ project'); await loadProjects(false); } catch (e) { toast(e.message); } }

  async function loadTemplates() { try { const d = await j(`/api/workspaces/${state.workspaceId}/templates`); state.catalog = d; const builtin = d.builtin || []; $('tplBase').innerHTML = builtin.map((x) => `<option value="${esc(x.id)}">${esc(x.name || x.id)}</option>`).join(''); $('templateList').innerHTML = (d.workspace || []).map((t) => `<div class="template-card">${t.previewUrl ? `<video src="${esc(t.previewUrl)}" muted loop controls preload="metadata"></video>` : ''}<div class="body"><strong>${esc(t.name)}</strong><small>${esc(t.baseTemplateId)} · v${esc(t.version)}</small><div class="badges"><span class="badge">${t.enabled ? 'ENABLED' : 'DISABLED'}</span><span class="badge">${t.dependencies?.ok ? 'READY' : 'MISSING'}</span></div><p class="hint">${esc(t.description || '')}</p><div class="row"><button data-edit="${t.id}">Sửa</button><button data-versions="${t.id}">Versions</button><button data-export="${t.id}">Export</button><button data-delete="${t.id}">Xóa</button></div></div></div>`).join('') || '<p class="hint">Chưa có template workspace.</p>'; document.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => openTemplate((d.workspace || []).find((x) => x.id === b.dataset.edit))); document.querySelectorAll('[data-versions]').forEach((b) => b.onclick = () => templateVersions(b.dataset.versions)); document.querySelectorAll('[data-delete]').forEach((b) => b.onclick = async () => { if (!confirm('Xóa template này?')) return; await j(`/api/workspaces/${state.workspaceId}/templates/${b.dataset.delete}`, {method:'DELETE'}); await loadTemplates(); }); document.querySelectorAll('[data-export]').forEach((b) => b.onclick = () => location.href = `/api/workspaces/${state.workspaceId}/templates/${b.dataset.export}/export`); } catch (e) { toast(e.message); } }
  async function templateVersions(id) { try { const d = await j(`/api/workspaces/${state.workspaceId}/templates/${id}/versions`); if (!(d.versions || []).length) return toast('Template chưa có version cũ.'); const lines = d.versions.map((v, i) => `${i + 1}. ${v.snapshot?.version || '?'} · ${v.createdAt}`).join('\n'); const pick = prompt(`Version history:\n${lines}\n\nNhập số để restore:`); const n = Number(pick); if (!n || !d.versions[n - 1]) return; await j(`/api/workspaces/${state.workspaceId}/templates/${id}/versions/${d.versions[n - 1].id}/restore`, {method:'POST'}); toast('Đã restore version'); await loadTemplates(); } catch (e) { toast(e.message); } }
  function openTemplate(t = null) { state.editingTemplate = t || null; $('tplName').value = t?.name || ''; $('tplBase').value = t?.baseTemplateId || $('tplBase').value; $('tplVersion').value = t?.version || '1.0.0'; $('tplDescription').value = t?.description || ''; $('tplPreview').value = t?.previewUrl || ''; $('tplEnabled').checked = t?.enabled !== false; $('templateDialog').showModal(); }
  async function saveTemplate() { const body = {name:$('tplName').value, baseTemplateId:$('tplBase').value, version:$('tplVersion').value, description:$('tplDescription').value, previewUrl:$('tplPreview').value, enabled:$('tplEnabled').checked, data:state.editingTemplate?.data || {}, style:state.editingTemplate?.style || {}}; try { if (state.editingTemplate) await j(`/api/workspaces/${state.workspaceId}/templates/${state.editingTemplate.id}`, {method:'PATCH', body:JSON.stringify(body)}); else await j(`/api/workspaces/${state.workspaceId}/templates`, {method:'POST', body:JSON.stringify(body)}); $('templateDialog').close(); toast('Đã lưu template'); await loadTemplates(); } catch (e) { toast(e.message); } }
  async function importTemplate() { const f = $('importTemplate').files[0]; if (!f) return; try { const pkg = JSON.parse(await f.text()); await j(`/api/workspaces/${state.workspaceId}/templates/import`, {method:'POST', body:JSON.stringify(pkg)}); toast('Import thành công'); await loadTemplates(); } catch (e) { toast(e.message); } finally { $('importTemplate').value = ''; } }

  async function loadApi() { try { const d = await j(`/api/workspaces/${state.workspaceId}/api-keys`); $('scopeList').innerHTML = (d.scopes || []).map((x) => `<label><input type="checkbox" value="${esc(x)}" checked>${esc(x)}</label>`).join(''); $('apiKeys').innerHTML = (d.keys || []).map((k) => `<div class="list-row"><div><strong>${esc(k.name)}</strong><small>${esc(k.prefix)} · ${k.scopes.length} scopes${k.revokedAt ? ' · REVOKED' : ''}</small></div>${k.revokedAt ? '' : `<button data-revoke="${k.id}">Thu hồi</button>`}</div>`).join('') || '<p class="hint">Chưa có API key.</p>'; document.querySelectorAll('[data-revoke]').forEach((b) => b.onclick = async () => { await j(`/api/workspaces/${state.workspaceId}/api-keys/${b.dataset.revoke}`, {method:'DELETE'}); await loadApi(); }); const u = await j(`/api/workspaces/${state.workspaceId}/api-usage?limit=50`); $('apiUsage').innerHTML = `<strong>${u.count} / ${u.limit}</strong><small> requests tháng ${esc(u.month)}</small>`; } catch (e) { toast(e.message); } }
  async function createApiKey() { try { const scopes = [...$('scopeList').querySelectorAll('input:checked')].map((x) => x.value); const d = await j(`/api/workspaces/${state.workspaceId}/api-keys`, {method:'POST', body:JSON.stringify({name:$('apiKeyName').value, scopes})}); $('newToken').textContent = `Lưu ngay — token chỉ hiện một lần:\n${d.token}`; $('newToken').classList.remove('hidden'); await loadApi(); } catch (e) { toast(e.message); } }

  async function loadWebhooks() { try { const d = await j(`/api/workspaces/${state.workspaceId}/webhooks`); $('webhookList').innerHTML = (d.webhooks || []).map((w) => `<div class="list-row"><div><strong>${esc(w.url)}</strong><small>${esc(w.events.join(', '))} · ${w.active ? 'active' : 'paused'} · ${esc(w.lastStatus || 'chưa gửi')}</small></div><div><button data-wh-test="${w.id}">Test</button><button data-wh-toggle="${w.id}" data-active="${w.active ? '1' : '0'}">${w.active ? 'Pause' : 'Resume'}</button><button data-wh-delete="${w.id}">Xóa</button></div></div>`).join('') || '<p class="hint">Chưa có webhook.</p>'; $('deliveryList').innerHTML = (d.deliveries || []).map((x) => `<div class="list-row"><div><strong>${esc(x.event)}</strong><small>${esc(x.status)} · HTTP ${esc(x.httpStatus || '-')} · ${esc(x.createdAt)}</small></div>${['failed','cancelled'].includes(x.status) ? `<button data-delivery-retry="${x.id}">Retry</button>` : ''}</div>`).join('') || '<p class="hint">Chưa có delivery.</p>'; document.querySelectorAll('[data-wh-test]').forEach((b) => b.onclick = async () => { try { const x = await j(`/api/workspaces/${state.workspaceId}/webhooks/${b.dataset.whTest}/test`, {method:'POST'}); toast(`Test webhook: ${x.result.ok ? 'OK' : 'FAIL'} HTTP ${x.result.status}`); await loadWebhooks(); } catch (e) { toast(e.message); } }); document.querySelectorAll('[data-wh-toggle]').forEach((b) => b.onclick = async () => { await j(`/api/workspaces/${state.workspaceId}/webhooks/${b.dataset.whToggle}`, {method:'PATCH', body:JSON.stringify({active:b.dataset.active !== '1'})}); await loadWebhooks(); }); document.querySelectorAll('[data-delivery-retry]').forEach((b) => b.onclick = async () => { await j(`/api/workspaces/${state.workspaceId}/webhook-deliveries/${b.dataset.deliveryRetry}/retry`, {method:'POST'}); await loadWebhooks(); }); document.querySelectorAll('[data-wh-delete]').forEach((b) => b.onclick = async () => { await j(`/api/workspaces/${state.workspaceId}/webhooks/${b.dataset.whDelete}`, {method:'DELETE'}); await loadWebhooks(); }); } catch (e) { toast(e.message); } }
  async function createWebhook() { try { const events = $('webhookEvents').value.split(',').map((x) => x.trim()).filter(Boolean); const d = await j(`/api/workspaces/${state.workspaceId}/webhooks`, {method:'POST', body:JSON.stringify({url:$('webhookUrl').value, events})}); $('newWebhookSecret').textContent = `Webhook signing secret (lưu ngay):\n${d.secret}`; $('newWebhookSecret').classList.remove('hidden'); await loadWebhooks(); } catch (e) { toast(e.message); } }
  async function loadActivity() { try { const d = await j(`/api/workspaces/${state.workspaceId}/activity?limit=120`); $('activityList').innerHTML = (d.activity || []).map((x) => `<div class="list-row"><div><strong>${esc(x.type)}</strong><small>${esc(x.userId || 'system')} · ${esc(x.at)} · ${esc(JSON.stringify(x.meta || {}))}</small></div></div>`).join('') || '<p class="hint">Chưa có activity.</p>'; } catch (e) { toast(e.message); } }
  function loadTab(tab) { if (tab === 'projects') loadProjects(false); if (tab === 'templates') loadTemplates(); if (tab === 'api') loadApi(); if (tab === 'webhooks') loadWebhooks(); if (tab === 'activity') loadActivity(); }

  boot().catch((e) => toast(e.message));
})();
