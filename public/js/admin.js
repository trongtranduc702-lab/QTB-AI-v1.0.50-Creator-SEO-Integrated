let token = sessionStorage.getItem("qtb_admin_token") || null;
// Migrate away from persistent localStorage tokens; admin auth now lasts only for this browser tab/session.
localStorage.removeItem("qtb_admin_token");
let currentStatus = "pending";
let toastTimer = null;
let allUsers = [];
let currentUserId = null;
let currentStaff = { role: sessionStorage.getItem("qtb_staff_role") || "admin", username: sessionStorage.getItem("qtb_staff_username") || "", authType: sessionStorage.getItem("qtb_staff_auth_type") || "" };

// v64: không còn demo admin/admin123. Admin phải đăng nhập bằng tài khoản thật từ .env/server.
if (token === 'demo-admin') {
  token = null;
  sessionStorage.removeItem('qtb_admin_token');
  localStorage.removeItem('qtb_admin_token');
}

function showToast(msg, isError) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.toggle("error", !!isError);
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3000);
}

function authHeaders() {
  const h={ "Content-Type": "application/json" };
  if(token) h.Authorization="Bearer "+token;
  return h;
}

function setAdminIdentity(name, sub, avatarUrl) {
  const nameEl = document.getElementById("adminProfileName");
  const subEl = document.getElementById("adminProfileSub");
  const avatarEl = document.getElementById("adminProfileAvatar");
  if (nameEl) nameEl.textContent = name || "Admin QTB";
  if (subEl) subEl.textContent = sub || "Xin chào,";
  if (avatarEl) {
    if (avatarUrl) {
      avatarEl.innerHTML = `<img src="${avatarUrl}" alt="avatar" style="width:100%;height:100%;border-radius:50%;object-fit:cover">`;
    } else {
      avatarEl.textContent = (name || "A").trim().charAt(0).toUpperCase();
    }
  }
}

async function loadGoogleIdentity() {
  try {
    const res = await fetch('/auth/me');
    const data = await res.json();
    if (data.loggedIn && data.user) {
      const u = data.user;
      setAdminIdentity(u.name || u.email || 'Người dùng', 'Google đã đăng nhập', u.avatar || '');
      return;
    }
  } catch (e) {}
  setAdminIdentity('Admin QTB', 'Xin chào,', '');
}

// ====== Views ======
function showLogin() {
  document.getElementById("loginView").classList.remove("hidden");
  document.getElementById("dashboardView").classList.add("hidden");
}
function applyStaffRole() {
  const isSupport=currentStaff.role==="support";
  document.querySelectorAll('[data-admin-group="finance"],[data-admin-group="work"],[data-admin-group="system"]').forEach(el=>el.classList.toggle('hidden',isSupport));
  document.querySelectorAll('.main-tab:not([data-view="users"])').forEach(el=>el.classList.toggle('hidden',isSupport));
  document.querySelector('.main-tab[data-view="requests"]')?.classList.toggle('hidden',isSupport);
  document.getElementById('openSettingsBtn')?.classList.toggle('hidden',isSupport||currentStaff.authType==='google');
  setAdminIdentity(currentStaff.username || (isSupport?'Support QTB':'Admin QTB'), isSupport?'Support · chỉ đọc':(currentStaff.authType==='google'?'Google Admin · toàn quyền':'Admin · toàn quyền'), '');

}
async function hydrateStaff(){
  try{ const r=await fetch('/api/admin/me',{headers:authHeaders()}); if(!r.ok) return false; const d=await r.json(); currentStaff={role:d.role||'admin',username:d.username||'',authType:d.authType||'password'}; sessionStorage.setItem('qtb_staff_role',currentStaff.role); sessionStorage.setItem('qtb_staff_username',currentStaff.username); sessionStorage.setItem('qtb_staff_auth_type',currentStaff.authType); return true; }catch(_){ return false; }
}
function showDashboard() {
  document.getElementById("loginView").classList.add("hidden");
  document.getElementById("dashboardView").classList.remove("hidden");
  applyStaffRole();
  navigateAdmin(currentStaff.role==="support"?"users":(location.hash.slice(1)||"overview"));
}

// ====== Login ======
document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const username = document.getElementById("loginUsername").value.trim();
  const password = document.getElementById("loginPassword").value;
  const errEl = document.getElementById("loginError");
  errEl.style.display = "none";

  try {
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (data.success) {
      token = data.token;
      currentStaff={role:data.role||"admin",username:data.username||username};
      sessionStorage.setItem("qtb_admin_token", token); sessionStorage.setItem("qtb_staff_role",currentStaff.role); sessionStorage.setItem("qtb_staff_username",currentStaff.username);
      showDashboard();
    } else {
      errEl.textContent = data.error || "Sai tài khoản hoặc mật khẩu admin";
      errEl.style.display = "block";
    }
  } catch (err) {
    errEl.textContent = "Không kết nối được server admin. Vui lòng kiểm tra backend/hosting.";
    errEl.style.display = "block";
  }
});

document.getElementById("logoutBtn").addEventListener("click", async () => {
  try { await fetch("/api/admin/logout", { method: "POST", headers: authHeaders() }); } catch (e) {}
  token = null;
  sessionStorage.removeItem("qtb_admin_token"); sessionStorage.removeItem("qtb_staff_role"); sessionStorage.removeItem("qtb_staff_username"); sessionStorage.removeItem("qtb_staff_auth_type");
  localStorage.removeItem("qtb_admin_token");
  setAdminIdentity("Admin QTB", "Xin chào,", "");
  location.replace("/");
});

// ====== Main Tabs ======
const ADMIN_VIEWS = ["overview", "requests", "users", "jobs", "affiliate", "growth", "downloads", "withdrawals", "api", "ops", "coinAudit"];
const VIEW_META={overview:['Tổng quan điều hành','Nắm tình hình và xử lý những việc cần chú ý.'],requests:['Yêu cầu nạp Coin','Kiểm tra thông tin chuyển khoản và biên lai trước khi duyệt.'],users:['Người dùng','Tìm tài khoản, xem lịch sử và quản lý số dư.'],jobs:['Tác vụ video','Theo dõi hàng đợi, tiến độ và các tác vụ gặp lỗi.'],affiliate:['Cộng tác viên','Theo dõi giới thiệu, hoa hồng và chi trả.'],growth:['Mã ưu đãi','Quản lý mã giảm giá, lượt dùng và nhắc hạn gói.'],downloads:['Lịch sử tải','Tra cứu các lượt tải video của người dùng.'],withdrawals:['Yêu cầu rút tiền','Kiểm tra thông tin nhận tiền, xử lý yêu cầu và cấu hình thưởng.'],api:['API & cấu hình','Kiểm tra dịch vụ kết nối, công cụ và giới hạn sử dụng.'],ops:['Giám sát & sao lưu','Theo dõi lỗi, hiệu năng và khả năng khôi phục dữ liệu.'],coinAudit:['Đối soát Coin','Kiểm tra giao dịch và các bất thường trong số dư.']};
let activeAdminView='overview',adminViewRevision=0;
function navigateAdmin(view,focus=false){
 if(!ADMIN_VIEWS.includes(view))view='overview';
 if(currentStaff.role==='support'&&view!=='users')view='users';
 activeAdminView=view;
 document.querySelectorAll('.main-tab[data-view]').forEach(b=>{const active=b.dataset.view===view;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
 document.getElementById('adminPageTitle').textContent=VIEW_META[view][0];document.getElementById('adminBreadcrumb').textContent=VIEW_META[view][0];document.getElementById('adminPageDescription').textContent=VIEW_META[view][1];
 history.replaceState(null,'','#'+view);closeAdminMenu();showAdminView(view);window.scrollTo({top:0,left:0,behavior:'auto'});
 if(focus)document.getElementById('adminPageTitle').focus({preventScroll:true});
}
async function showAdminView(view){
 const revision=++adminViewRevision;
 ADMIN_VIEWS.forEach(v=>document.getElementById('view'+v.charAt(0).toUpperCase()+v.slice(1))?.classList.toggle('hidden',v!==view));
 stopJobPoll();
 const refresh=document.getElementById('adminRefreshBtn');refresh.disabled=true;document.getElementById('adminSyncState').textContent='Đang cập nhật…';
 try{
  if(view==='overview')await Promise.all([loadStats(),loadDashboardOverview()]);
  if(view==='requests')await loadRequests();
  if(view==='users')await loadUsers();
  if(view==='jobs'){await loadAdminJobs();if(activeAdminView==='jobs')startJobPoll()}
  if(view==='affiliate')await loadAffiliates();
  if(view==='growth'&&window.QTBGrowthAdmin)await window.QTBGrowthAdmin.load();
  if(view==='downloads')await loadDownloads();
  if(view==='withdrawals')await Promise.all([loadSettings(),loadWithdrawals()]);
  if(view==='api')await Promise.all([loadDeployStatus(),loadApiStatus(),loadDownloaderStatus(),loadUsageLimits()]);
  if(view==='ops')await Promise.all([window.QTBAdminOps?.loadOverview(),window.QTBRecovery?.loadRecovery()]);
  if(view==='coinAudit')await window.QTBAdminOps?.loadCoinAudit();
  if(revision===adminViewRevision)document.getElementById('adminSyncState').textContent='Kiểm tra lúc '+new Date().toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
 }catch(e){if(revision===adminViewRevision){document.getElementById('adminSyncState').textContent='Có dữ liệu chưa tải được';showToast(e.message||'Không tải được dữ liệu',true)}}finally{if(revision===adminViewRevision)refresh.disabled=false}
}
function closeAdminMenu(){document.body.classList.remove('admin-menu-open');document.getElementById('adminMenuBtn').setAttribute('aria-expanded','false');document.getElementById('adminMenuScrim').hidden=true;document.getElementById('adminMain').inert=false;document.querySelector('.admin-topbar-right').inert=false;document.getElementById('adminSidebar').inert=matchMedia('(max-width:1000px)').matches;}
document.querySelectorAll('.main-tab[data-view]').forEach(b=>b.addEventListener('click',()=>navigateAdmin(b.dataset.view,true)));
document.addEventListener('click',e=>{const b=e.target.closest('[data-admin-open]');if(b)navigateAdmin(b.dataset.adminOpen,true)});
document.getElementById('adminRefreshBtn').addEventListener('click',()=>showAdminView(activeAdminView));
document.getElementById('adminMenuBtn').addEventListener('click',()=>{if(document.body.classList.contains('admin-menu-open'))return closeAdminMenu();document.getElementById('adminSidebar').inert=false;document.body.classList.add('admin-menu-open');document.getElementById('adminMenuBtn').setAttribute('aria-expanded','true');document.getElementById('adminMenuScrim').hidden=false;document.getElementById('adminMain').inert=true;document.querySelector('.admin-topbar-right').inert=true;document.getElementById('adminNavSearch').focus()});
document.getElementById('adminMenuScrim').addEventListener('click',()=>{closeAdminMenu();document.getElementById('adminMenuBtn').focus()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(document.body.classList.contains('admin-menu-open')){closeAdminMenu();document.getElementById('adminMenuBtn').focus()}else settingsModal.classList.remove('open')}if(e.key==='Tab'&&document.body.classList.contains('admin-menu-open')){const els=[...document.querySelectorAll('#adminSidebar a,#adminSidebar input,#adminSidebar button')].filter(el=>el.getClientRects().length),first=els[0],last=els[els.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}});
const navSearch=document.getElementById('adminNavSearch');navSearch.addEventListener('input',()=>{const normalize=v=>v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d');const q=normalize(navSearch.value.trim());let count=0;document.querySelectorAll('.admin-nav-group').forEach(group=>{let matches=0;group.querySelectorAll('.main-tab').forEach(b=>{const match=normalize(b.textContent).includes(q);b.classList.toggle('nav-filtered',!match);if(match&&!b.classList.contains('hidden'))matches++});group.classList.toggle('nav-filtered',matches===0);count+=matches});document.getElementById('adminNavEmpty').hidden=!!count});
window.addEventListener('hashchange',()=>navigateAdmin(location.hash.slice(1)));
matchMedia('(min-width:1001px)').addEventListener('change',e=>{if(e.matches)closeAdminMenu()});

// ====== Stats ======
async function loadStats(){
 const grid=document.getElementById('statsGrid');
 try{const r=await fetch('/api/admin/stats',{headers:authHeaders()});if(r.status===401)return handleUnauthorized();if(!r.ok)throw Error('Không tải được số liệu tổng quan.');const d=await r.json();
 const rows=[['Yêu cầu chờ duyệt',Number(d.pending||0).toLocaleString('vi-VN'),'Cần kiểm tra thanh toán','requests'],['Tổng doanh thu',Number(d.totalRevenue||0).toLocaleString('vi-VN')+' đ','Từ yêu cầu đã duyệt','requests'],['Người dùng',Number(d.totalUsers||0).toLocaleString('vi-VN'),'Tài khoản trên hệ thống','users'],['Coin đã cấp',Number(d.totalCoinsIssued||0).toLocaleString('vi-VN'),'Từ các yêu cầu đã duyệt','coinAudit']];
 grid.innerHTML=rows.map(([label,value,note,view])=>`<button type="button" class="stat-card" data-admin-open="${view}"><span class="l">${label}</span><strong class="v">${value}</strong><span class="stat-sub">${note}</span></button>`).join('');
 document.getElementById('adminOperationsSummary').innerHTML=`<div><span>Tổng tác vụ video</span><strong>${Number(d.totalJobs||0).toLocaleString('vi-VN')}</strong></div><div><span>Tổng lượt tải</span><strong>${Number(d.totalDownloads||0).toLocaleString('vi-VN')}</strong></div><div><span>Chi phí API tháng <small>(ước tính)</small></span><strong>$${Number(d.apiCostMonth||0).toFixed(2)}</strong></div>`;
 const badge=document.getElementById('adminPendingBadge');badge.hidden=!d.pending;badge.textContent=Number(d.pending||0).toLocaleString('vi-VN');
 }catch(e){grid.innerHTML='<p class="empty-msg">'+escHtml(e.message)+'</p>';throw e}
}
async function loadDashboardOverview(){
 try{const r=await fetch('/api/admin/dashboard',{headers:authHeaders()});if(r.status===401)return handleUnauthorized();if(!r.ok)throw Error('Không tải được dữ liệu điều hành.');const d=await r.json();
 const jobs=d.jobs||{};document.getElementById('adminQueueSummary').textContent=Number(jobs.queued||0)+' đang chờ · '+Number(jobs.processing||0)+' đang xử lý';const tasks=[['Thanh toán chờ duyệt',d.pending,'requests',Number(d.pendingAmount||0).toLocaleString('vi-VN')+' đ đang chờ kiểm tra'],['Yêu cầu rút tiền',d.withdrawalsPending,'withdrawals','Cần đối chiếu tài khoản nhận tiền'],['Tác vụ lỗi trong 24 giờ',jobs.failed24h,'jobs','Mở danh sách để xem nguyên nhân']];
 document.getElementById('adminAttentionList').innerHTML=tasks.map(([label,value,view,note])=>`<button type="button" class="attention-row" data-admin-open="${view}"><span><strong>${label}</strong><small>${note}</small></span><span class="attention-count ${Number(value)>0?'needs-action':''}">${Number(value||0).toLocaleString('vi-VN')}</span><span class="attention-go">Xem</span></button>`).join('');
 const max=Math.max(1,...d.days.map(day=>day.requests)),sum=d.days.reduce((n,day)=>n+day.requests,0);const chart=document.getElementById('adminDailyChart');chart.setAttribute('aria-label',d.days.map(day=>day.date+': '+day.requests+' yêu cầu').join('; '));chart.innerHTML=d.days.map(day=>`<div class="daily-bar-column"><span class="daily-value">${day.requests}</span><div class="daily-track"><i style="height:${Math.round(day.requests/max*100)}%"></i></div><span class="daily-label">${day.date.slice(8)}/${day.date.slice(5,7)}</span></div>`).join('');document.getElementById('adminChartTotal').textContent=sum.toLocaleString('vi-VN')+' yêu cầu';
 updateRecentActivities(d.recent||[]);
 }catch(e){for(const id of ['adminAttentionList','adminDailyChart','recentActivityList'])document.getElementById(id).innerHTML='<p class="empty-msg">'+escHtml(e.message)+'</p>';throw e}
}

function updateRecentActivities(requests=[]){
 const box=document.getElementById('recentActivityList');if(!box)return;
 const labels={pending:'Chờ duyệt',approved:'Đã duyệt',rejected:'Từ chối'};
 box.innerHTML=requests.length?requests.slice(0,5).map(r=>`<div class="recent-item"><div class="recent-body"><strong>${escHtml(r.userName||'Người dùng')}</strong><span>${escHtml(new Date(r.createdAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}))} · ${escHtml(r.kind==='subscription'?'Gói tháng':'Nạp Coin')}</span></div><div class="recent-side"><strong>${Number(r.amount||0).toLocaleString('vi-VN')} đ</strong><span class="status ${escHtml(r.status)}">${escHtml(labels[r.status]||r.status||'Chưa rõ')}</span></div></div>`).join(''):'<p class="empty-msg">Chưa có giao dịch. Yêu cầu mới sẽ xuất hiện tại đây.</p>';
}

async function hydrateSecureProof(img) {
  const filename = img && img.dataset ? img.dataset.proofFilename : "";
  if (!filename) return;
  try {
    const res = await fetch(`/api/admin/proofs/${encodeURIComponent(filename)}`, { headers: authHeaders() });
    if (res.status === 401) return handleUnauthorized();
    if (!res.ok) throw new Error("proof_fetch_failed");
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    img.src = objectUrl;
    const link = img.closest("a");
    if (link) link.href = objectUrl;
    img.addEventListener("load", () => setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000), { once: true });
  } catch (_) {
    img.alt = "Không tải được ảnh biên lai";
  }
}

function hydrateSecureProofs(root) {
  (root || document).querySelectorAll("img[data-proof-filename]").forEach(hydrateSecureProof);
}

// ====== Requests ======
async function loadRequests() {
  try {
    const url = currentStatus ? `/api/admin/requests?status=${currentStatus}` : `/api/admin/requests`;
    const res = await fetch(url, { headers: authHeaders() });
    if (res.status === 401) return handleUnauthorized();
    const data = await res.json();
    if (!res.ok) throw Error(data.error || "Không tải được dữ liệu.");
    const list = document.getElementById("requestList");
    list.innerHTML = "";
    if (!data.requests.length) {
      list.innerHTML = `<div class="empty-msg">Không có yêu cầu nào.</div>`;

      return;
    }

    const statusLabels = { pending: "Đang chờ", approved: "Đã duyệt", rejected: "Từ chối" };
    data.requests.forEach(r => {
      const div = document.createElement("div");
      div.className = "req-card";
      const actions = r.status === "pending" ? `
        <div class="req-actions">
          <button class="approve-btn" data-request-approve="${escHtml(r.id)}"> Duyệt</button>
          <button class="reject-btn" data-request-reject="${escHtml(r.id)}"> Từ chối</button>
        </div>
      ` : "";
      const matchBadge = (r.contentMatched)
        ? `<span style="color:#10b981;font-weight:700"> Nội dung khớp (${escHtml(r.expectedNote || "")})</span>`
        : `<span style="color:#f59e0b;font-weight:700"> Chưa khớp${r.expectedNote ? " (cần: " + escHtml(r.expectedNote) + ")" : ""}</span>`;
      const proofUrl = r.proofUrl || (r.proof && r.proof.url) || "";
      const proofFilename = (r.proof && r.proof.filename) || (proofUrl ? proofUrl.split("/").pop() : "");
      const proofHtml = proofFilename
        ? `<div class="proof-admin-box"><a href="#" target="_blank" rel="noopener noreferrer"><img data-proof-filename="${escHtml(proofFilename)}" alt="Ảnh biên lai chuyển khoản"/></a><div><b>Đã gửi ảnh biên lai</b><span>Ảnh được tải qua phiên admin bảo mật.</span></div></div>`
        : `<span style="color:#f97316;font-weight:800"> Chưa có ảnh biên lai</span>`;
      div.innerHTML = `
        <header class="request-header"><div><strong>${escHtml(r.userName||r.userId)}</strong><span>${escHtml(r.userEmail||r.userId)}</span></div><div class="request-amount"><strong>${Number(r.amount||0).toLocaleString('vi-VN')} đ</strong><span class="status ${escHtml(r.status)}">${statusLabels[r.status]||escHtml(r.status)}</span></div></header>
        <dl class="request-facts"><div><dt>Gói đăng ký</dt><dd>${escHtml(r.packageLabel||(r.kind==='subscription'?r.planName||'Gói tháng':Number(r.coins||0).toLocaleString('vi-VN')+' Coin'))}</dd></div><div><dt>Thời gian gửi</dt><dd>${new Date(r.createdAt).toLocaleString('vi-VN')}</dd></div><div><dt>Đối chiếu chuyển khoản</dt><dd>${matchBadge}</dd></div></dl>
        <details class="request-details"><summary>Xem thông tin chuyển khoản & biên lai</summary>
        <div class="row"><span>Mã giao dịch</span><b>${escHtml(r.transactionRef||'Chưa cung cấp')}</b></div><div class="row"><span>Nội dung chuyển khoản</span><b>${escHtml(r.note||'Chưa cung cấp')}</b></div><div class="row"><span>Kênh QR</span><b>${escHtml(r.qrMethod||'QR 1')}</b></div>
        ${r.kind==='subscription'?`<div class="row"><span>Thời hạn & Coin tặng kèm</span><b>${Number(r.durationDays||30)} ngày · ${Number(r.coins||0).toLocaleString('vi-VN')} Coin${r.subscriptionEndsAt?' · hết hạn '+new Date(r.subscriptionEndsAt).toLocaleString('vi-VN'):''}</b></div>`:''}
        <div class="row"><span>Ảnh chuyển khoản</span>${proofHtml}</div></details>${actions}`;
      list.appendChild(div);
      hydrateSecureProofs(div);
    });
    filterRequestCards();
  } catch (err) { document.getElementById('requestList').innerHTML = '<div class="empty-msg">Không tải được dữ liệu. Hãy bấm Làm mới để thử lại.</div>'; showToast('Không tải được dữ liệu. Hãy thử làm mới.',true); }
}

async function approveRequest(id) {
  try {
    const res = await fetch(`/api/admin/requests/${id}/approve`, { method: "POST", headers: authHeaders() });
    if (res.status === 401) return handleUnauthorized();
    const data = await res.json();
    if (data.success) { showToast(" Đã duyệt yêu cầu"); loadRequests(); loadStats(); }
    else showToast(" " + (data.error || "Lỗi"), true);
  } catch (err) { showToast(" Lỗi kết nối", true); }
}

async function rejectRequest(id) {
  try {
    const res = await fetch(`/api/admin/requests/${id}/reject`, { method: "POST", headers: authHeaders() });
    if (res.status === 401) return handleUnauthorized();
    const data = await res.json();
    if (data.success) { showToast("Đã từ chối yêu cầu"); loadRequests(); loadStats(); }
    else showToast(" " + (data.error || "Lỗi"), true);
  } catch (err) { showToast(" Lỗi kết nối", true); }
}

// ====== Users ======
async function loadUsers() {
  try {
    const res = await fetch("/api/admin/users", { headers: authHeaders() });
    if (res.status === 401) return handleUnauthorized();
    const data = await res.json();
    if (!res.ok) throw Error(data.error || "Không tải được dữ liệu.");
    allUsers = data.users || [];
    renderUsersTable(allUsers);
  } catch (err) { document.getElementById('userTableBody').innerHTML = '<tr><td colspan="8" class="empty-msg">Không tải được dữ liệu. Hãy bấm Làm mới để thử lại.</td></tr>'; showToast('Không tải được dữ liệu. Hãy thử làm mới.',true); }
}

function renderUsersTable(users) {
  const tbody = document.getElementById("userTableBody");
  const empty = document.getElementById("userTableEmpty");
  tbody.innerHTML = "";
  if (!users.length) {
    empty.classList.remove("hidden");
    return;
  }
  empty.classList.add("hidden");

  users.forEach(u => {
    const tr = document.createElement("tr");
    const avatarHtml = u.avatar
      ? `<img src="${u.avatar}" class="user-avatar" alt=""/>`
      : `<div class="user-avatar-placeholder"></div>`;
    const lastActive = u.lastActive ? new Date(u.lastActive).toLocaleString("vi-VN") : "—";
    tr.innerHTML = `
      <td>
        <div class="user-name-cell">
          ${avatarHtml}
          <div>
            <div class="user-name-text">${escHtml(u.name || u.id)}</div>
            <div class="user-email-text">${escHtml(u.email || "")}</div>
            <div class="user-email-text user-activity-mini"> ${u.activity?.downloads || 0} tải ·  ${u.activity?.jobs || 0} AI ·  ${(u.activity?.ttsChars || 0).toLocaleString()} ký tự</div>
          </div>
        </div>
      </td>
      <td><span class="login-type-badge ${u.loginType || 'demo'}">${u.loginType === 'google' ? ' Google' : 'Tài khoản'}</span></td>
      <td><span class="balance-val">${(u.balance || 0).toLocaleString()}</span> <span class="coin-ic"></span></td>
      <td>
        ${u.totalRequests} yêu cầu
        ${u.pendingRequests > 0 ? `<span class="status pending" style="margin-left:6px">${u.pendingRequests} chờ</span>` : ""}
      </td>
      <td style="font-size:12px;color:var(--muted)">${lastActive}</td>
      <td>
        <div class="action-btns">
          <button class="btn btn-sm" onclick="openUserDetail('${u.id}')">Chi tiết</button>
          <button class="btn btn-sm btn-red" onclick="deleteUser('${u.id}', '${escHtml(u.name || u.id)}')">Xóa</button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

// Search filter
document.getElementById("userSearchInput").addEventListener("input", (e) => {
  const q = e.target.value.toLowerCase().trim();
  if (!q) { renderUsersTable(allUsers); return; }
  const filtered = allUsers.filter(u =>
    (u.name || "").toLowerCase().includes(q) ||
    (u.email || "").toLowerCase().includes(q) ||
    (u.id || "").toLowerCase().includes(q)
  );
  renderUsersTable(filtered);
});

document.getElementById("refreshUsersBtn").addEventListener("click", loadUsers);

// ====== User Detail Panel ======
async function openUserDetail(userId) {
  currentUserId = userId;
  try {
    const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, { headers: authHeaders() });
    if (res.status === 401) return handleUnauthorized();
    const u = await res.json();

    const panel = document.getElementById("userDetailPanel");
    panel.classList.add("open");
    panel.scrollIntoView({ behavior: "smooth", block: "start" });

    // Avatar
    const avatarEl = document.getElementById("userDetailAvatar");
    avatarEl.innerHTML = u.avatar
      ? `<img src="${u.avatar}" class="user-detail-avatar" alt=""/>`
      : `<div class="user-detail-avatar-placeholder"></div>`;

    document.getElementById("userDetailName").textContent = u.name || userId;
    document.getElementById("userDetailEmail").textContent = u.email || "";
    document.getElementById("userDetailId").textContent = "ID: " + userId + (u.loginType ? " · " + u.loginType : "") + (u.email ? " · Google: " + u.email : "");

    // Stats
    const approvedReqs = (u.requests || []).filter(r => r.status === "approved" && !r.isAdminAdjust);
    const totalTopup = approvedReqs.reduce((s, r) => s + (r.amount || 0), 0);
    const joinDate = u.createdAt ? new Date(u.createdAt).toLocaleDateString("vi-VN") : "—";
    const totals = u.totals || {};
    document.getElementById("userDetailStats").innerHTML = `
      <div class="user-detail-stat"><div class="sv">${(u.balance || 0).toLocaleString()} <span class="coin-ic"></span></div><div class="sl">Số dư hiện tại</div></div>
      <div class="user-detail-stat"><div class="sv">${(u.requests || []).length}</div><div class="sl">Tổng yêu cầu nạp</div></div>
      <div class="user-detail-stat"><div class="sv">${totalTopup.toLocaleString()} đ</div><div class="sl">Tổng đã nạp</div></div>
      <div class="user-detail-stat"><div class="sv">${joinDate}</div><div class="sl">Ngày tham gia</div></div>
      <div class="user-detail-stat"><div class="sv">${u.subscription && u.subscription.status === 'active' ? escHtml(u.subscription.planName || 'Gói tháng') : 'Miễn phí'}</div><div class="sl">Gói hiện tại${u.subscription && u.subscription.status === 'active' && u.subscription.endsAt ? ' · đến ' + new Date(u.subscription.endsAt).toLocaleDateString('vi-VN') : ''}</div></div>
      <div class="user-detail-stat"><div class="sv">${(totals.downloads || 0).toLocaleString()}</div><div class="sl">Lượt tải video</div></div>
      <div class="user-detail-stat"><div class="sv">${(totals.jobs || 0).toLocaleString()}</div><div class="sl">AI jobs</div></div>
      <div class="user-detail-stat"><div class="sv">${(totals.ttsChars || 0).toLocaleString()}</div><div class="sl">Ký tự TTS</div></div>
      <div class="user-detail-stat"><div class="sv">$${Number(totals.apiCostUsdEstimate || 0).toFixed(3)}</div><div class="sl">Ước tính API cost</div></div>
    `;

    // Requests history
    const tbody = document.getElementById("userDetailRequests");
    const emptyMsg = document.getElementById("userDetailRequestsEmpty");
    tbody.innerHTML = "";
    const reqs = (u.requests || []).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    if (!reqs.length) {
      emptyMsg.classList.remove("hidden");
    } else {
      emptyMsg.classList.add("hidden");
      const statusMap = { pending: "Đang chờ", approved: "Đã duyệt", rejected: "Từ chối" };
      reqs.forEach(r => {
        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td style="color:var(--muted)">${new Date(r.createdAt).toLocaleString("vi-VN")}</td>
          <td style="font-weight:700">${r.kind === 'subscription' ? escHtml(r.planName || 'Gói tháng') : ((r.coins > 0 ? '+' : '') + Number(r.coins || 0).toLocaleString() + ' Q')}</td>
          <td>${(r.amount || 0).toLocaleString()} đ</td>
          <td style="font-size:11px;color:var(--muted)">${escHtml(r.transactionRef || "—")}<br><span style="color:#60a5fa">${escHtml(r.qrMethod || "QR 1")}</span></td>
          <td><span class="status ${r.status}">${statusMap[r.status] || r.status}</span></td>
        `;
        tbody.appendChild(tr);
      });
    }

    // Tổng hợp nhanh hoạt động khác của user (download / AI / TTS) để admin không nhìn nhầm Guest.
    const detailPanel = document.getElementById("userDetailPanel");
    let activityBox = document.getElementById("userActivitySummary");
    if (detailPanel && !activityBox) {
      activityBox = document.createElement("div");
      activityBox.id = "userActivitySummary";
      activityBox.className = "user-activity-summary";
      const reqWrap = detailPanel.querySelector(".user-requests-table") || detailPanel;
      reqWrap.parentNode.insertBefore(activityBox, reqWrap);
    }
    if (activityBox) {
      const latestDownload = (u.downloads || [])[0];
      const latestJob = (u.jobs || [])[0];
      const latestVietsub = (u.vietsubs || [])[0];
      activityBox.innerHTML = `
        <div><b> Tải video</b><span>${(u.totals?.downloads || 0).toLocaleString()} lượt${latestDownload ? " · gần nhất: " + new Date(latestDownload.createdAt).toLocaleString("vi-VN") : ""}</span></div>
        <div><b> AI jobs</b><span>${(u.totals?.jobs || 0).toLocaleString()} job${latestJob ? " · " + (latestJob.status || "") : ""}</span></div>
        <div><b> Vietsub</b><span>${(u.totals?.vietsubs || 0).toLocaleString()} job${latestVietsub ? " · " + (latestVietsub.status || "") : ""}</span></div>
      `;
    }

    // Reset adjust form
    document.getElementById("adjustAmount").value = "";
    document.getElementById("adjustReason").value = "";

  } catch (err) { showToast(" Không tải được thông tin user", true); }
}

document.getElementById("userDetailClose").addEventListener("click", () => {
  document.getElementById("userDetailPanel").classList.remove("open");
  currentUserId = null;
});

// Adjust Q balance
document.getElementById("adjustSubmitBtn").addEventListener("click", async () => {
  if (!currentUserId) return;
  const amountStr = document.getElementById("adjustAmount").value.trim();
  const reason = document.getElementById("adjustReason").value.trim() || "Admin điều chỉnh";
  const amount = parseInt(amountStr, 10);
  if (isNaN(amount) || amount === 0) {
    showToast("Vui lòng nhập số Q hợp lệ (dương hoặc âm)", true);
    return;
  }
  if (reason.length < 4) { showToast("Vui lòng nhập lý do rõ ràng (ít nhất 4 ký tự)", true); return; }
  if (!confirm(`Xác nhận ${amount > 0 ? 'CỘNG' : 'TRỪ'} ${Math.abs(amount).toLocaleString()} Q cho user này?\n\nLý do: ${reason}`)) return;
  try {
    const res = await fetch(`/api/admin/users/${encodeURIComponent(currentUserId)}/adjust-coins`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ amount, reason, confirmation: "CONFIRM" })
    });
    if (res.status === 401) return handleUnauthorized();
    const data = await res.json();
    if (data.success) {
      showToast(` Đã ${amount > 0 ? 'cộng' : 'trừ'} ${Math.abs(amount)} Q. Số dư mới: ${data.after.toLocaleString()} Q`);
      openUserDetail(currentUserId); // refresh
      loadStats();
      loadUsers();
    } else {
      showToast(" " + (data.error || "Lỗi"), true);
    }
  } catch (err) { showToast(" Lỗi kết nối", true); }
});

// Cộng/trừ số dư khả dụng (affiliate withdrawable) — để test rút
document.addEventListener("DOMContentLoaded", () => {
  loadGoogleIdentity();
  const btn = document.getElementById("adjustWdSubmitBtn");
  if (!btn) return;
  btn.addEventListener("click", async () => {
    if (!currentUserId) return;
    const amount = parseFloat(document.getElementById("adjustWdAmount").value);
    if (!Number.isFinite(amount) || amount === 0) { showToast("Nhập số xu hợp lệ", true); return; }
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(currentUserId)}/affiliate/adjust`, {
        method: "POST", headers: authHeaders(), body: JSON.stringify({ amount }) });
      if (res.status === 401) return handleUnauthorized();
      const data = await res.json();
      if (data.success) {
        showToast(` Số dư khả dụng mới: ${data.withdrawable} xu`);
        document.getElementById("adjustWdAmount").value = "";
        openUserDetail(currentUserId);
      } else showToast(" " + (data.error || "Lỗi"), true);
    } catch (e) { showToast(" Lỗi kết nối", true); }
  });
});

async function deleteUser(userId, name) {
  if (!confirm(`Xác nhận xóa người dùng "${name}"?\nToàn bộ dữ liệu và lịch sử giao dịch sẽ bị xóa.`)) return;
  try {
    const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: "DELETE",
      headers: authHeaders()
    });
    if (res.status === 401) return handleUnauthorized();
    const data = await res.json();
    if (data.success) {
      showToast(` Đã xóa người dùng ${name}`);
      if (currentUserId === userId) {
        document.getElementById("userDetailPanel").classList.remove("open");
        currentUserId = null;
      }
      loadUsers();
      loadStats();
    } else {
      showToast(" " + (data.error || "Lỗi"), true);
    }
  } catch (err) { showToast(" Lỗi kết nối", true); }
}

// ====== Unauthorized handler ======
function handleUnauthorized() {
  token = null;
  sessionStorage.removeItem("qtb_admin_token");
  sessionStorage.removeItem("qtb_staff_auth_type");
  localStorage.removeItem("qtb_admin_token");
  location.replace("/?admin=expired");
}

function filterRequestCards(){const input=document.getElementById('requestSearchInput'),q=input.value.toLowerCase().trim();let count=0;document.querySelectorAll('#requestList .req-card').forEach(card=>{const match=card.textContent.toLowerCase().includes(q);card.hidden=!match;if(match)count++});document.getElementById('requestSearchEmpty').hidden=!q||count>0;}
document.getElementById('requestSearchInput').addEventListener('input',filterRequestCards);
document.getElementById('requestList').addEventListener('click',async e=>{const button=e.target.closest('[data-request-approve],[data-request-reject]');if(!button)return;const card=button.closest('.req-card'),buttons=[...card.querySelectorAll('.req-actions button')];buttons.forEach(b=>b.disabled=true);card.setAttribute('aria-busy','true');try{if(button.dataset.requestApprove)await approveRequest(button.dataset.requestApprove);else await rejectRequest(button.dataset.requestReject)}finally{buttons.forEach(b=>b.disabled=false);card.removeAttribute('aria-busy')}});

// ====== Request Tabs ======
document.querySelectorAll("#viewRequests .tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll("#viewRequests .tab").forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    currentStatus = tab.dataset.status;
    loadRequests();
  });
});

// ====== Settings modal ======
const settingsModal = document.getElementById("settingsModal");
document.getElementById("openSettingsBtn").addEventListener("click", () => {
  document.getElementById("currentPassword").value = "";
  document.getElementById("newPassword").value = "";
  settingsModal.classList.add("open");
});
document.getElementById("cancelSettingsBtn").addEventListener("click", () => {
  settingsModal.classList.remove("open");
});
settingsModal.addEventListener("click", (e) => {
  if (e.target === settingsModal) settingsModal.classList.remove("open");
});
document.getElementById("saveAdminPasswordBtn").addEventListener("click", async () => {
  const currentPassword = document.getElementById("currentPassword").value;
  const newPassword = document.getElementById("newPassword").value;
  if (!currentPassword || !newPassword) { showToast("Vui lòng nhập đầy đủ thông tin", true); return; }
  try {
    const res = await fetch("/api/admin/change-password", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ currentPassword, newPassword })
    });
    if (res.status === 401) return handleUnauthorized();
    const data = await res.json();
    if (data.success) { showToast(" Đổi mật khẩu thành công"); settingsModal.classList.remove("open"); }
    else showToast(" " + (data.error || "Lỗi"), true);
  } catch (err) { showToast(" Lỗi kết nối", true); }
});

// ====== Helpers ======
function escHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ====== Init ======
hydrateStaff().then(ok=>{ if(ok) showDashboard(); else handleUnauthorized(); });

// Auto-refresh every 30s
setInterval(() => {
  if (!document.getElementById("dashboardView").classList.contains("hidden")) {
    if(!document.hidden&&!document.activeElement?.matches('input,textarea,select')&&!document.querySelector('.modal-overlay.open')) showAdminView(activeAdminView);
  }
}, 30000);

// ══════════════════════════════════════════════════════
// ── VIDEO JOBS (admin view) ───────────────────────────
// ══════════════════════════════════════════════════════

let allAdminJobs   = [];
let currentJobStatus = "";
let jobPollTimer   = null;

// Switch tabs — extend the existing main-tab listener to handle 'jobs'


function startJobPoll() {
  stopJobPoll();
  jobPollTimer = setInterval(() => {
    const jobsVisible = !document.getElementById("viewJobs").classList.contains("hidden");
    if (jobsVisible && !document.hidden && !document.activeElement?.matches('input,textarea,select')) loadAdminJobs();
  }, 4000);
}
function stopJobPoll() {
  if (jobPollTimer) { clearInterval(jobPollTimer); jobPollTimer = null; }
}

async function loadAdminJobs() {
  try {
    const url = currentJobStatus
      ? `/api/jobs/admin/all?status=${currentJobStatus}`
      : `/api/jobs/admin/all`;
    const res  = await fetch(url, { headers: authHeaders() });
    if (res.status === 401) return handleUnauthorized();
    const data = await res.json();
    if (!res.ok) throw Error(data.error || "Không tải được dữ liệu.");
    allAdminJobs = data.jobs || [];
    renderAdminJobs(allAdminJobs);
    renderJobStats(allAdminJobs);
  } catch (e) { document.getElementById('adminJobList').innerHTML = '<div class="empty-msg">Không tải được dữ liệu. Hãy bấm Làm mới để thử lại.</div>'; showToast('Không tải được dữ liệu. Hãy thử làm mới.',true); }
}

function renderJobStats(jobs) {
  const row = document.getElementById("jobsStatsRow");
  if (!row) return;
  const total      = jobs.length;
  const queued     = jobs.filter(j => j.status === "queued").length;
  const processing = jobs.filter(j => j.status === "processing").length;
  const done       = jobs.filter(j => j.status === "done").length;
  const failed     = jobs.filter(j => j.status === "failed").length;
  row.innerHTML = `
    <div class="job-stat-pill"><span>${total}</span>Tổng job</div>
    <div class="job-stat-pill processing"><span>${processing}</span>Đang xử lý</div>
    <div class="job-stat-pill queued"><span>${queued}</span>Hàng đợi</div>
    <div class="job-stat-pill done"><span>${done}</span>Hoàn thành</div>
    <div class="job-stat-pill failed"><span>${failed}</span>Thất bại</div>
  `;
}

function renderAdminJobs(jobs) {
  const el = document.getElementById("adminJobList");
  if (!el) return;
  if (!jobs.length) {
    el.innerHTML = `<div class="empty-msg">Không có video job nào.</div>`;
    return;
  }
  el.innerHTML = jobs.map(j => renderAdminJobCard(j)).join("");
}

function renderAdminJobCard(j) {
  const sMap = {
    queued:     { cls: "st-queued",     icon: "⏳", label: "Xếp hàng" },
    processing: { cls: "st-processing", icon: "", label: "Đang xử lý" },
    done:       { cls: "st-done",       icon: "", label: "Hoàn thành" },
    failed:     { cls: "st-failed",     icon: "", label: "Thất bại" }
  };
  const s   = sMap[j.status] || sMap.queued;
  const pct = j.progress || 0;
  const u   = j.user || {};

  const avatarHtml = u.avatar
    ? `<img src="${u.avatar}" class="ajc-user-avatar" alt=""/>`
    : `<div class="ajc-user-avatar-placeholder"></div>`;

  const progressBar = (j.status !== "failed") ? `
    <div class="ajc-progress-row">
      <div class="ajc-track">
        <div class="ajc-fill ${j.status==="processing"?"anim":""} ${j.status==="done"?"done-fill":""}"
             style="width:${pct}%"></div>
      </div>
      <span class="ajc-pct" style="${j.status==="done"?"color:var(--green)":""}">${pct}%</span>
    </div>` : "";

  const eta = (j.status === "processing" && j.estimatedSeconds && j.processingStartedAt)
    ? (() => {
        const elapsed = (Date.now() - new Date(j.processingStartedAt).getTime()) / 1000;
        const rem = Math.max(0, j.estimatedSeconds - elapsed);
        return rem < 5 ? "Sắp xong..." : `~${Math.round(rem)}s còn lại`;
      })() : "";

  const timeLabel = j.status === "done"
    ? `Xong lúc ${new Date(j.completedAt).toLocaleString("vi-VN")}`
    : j.status === "processing" && j.processingStartedAt
    ? `Bắt đầu ${new Date(j.processingStartedAt).toLocaleString("vi-VN")}`
    : `Gửi lúc ${new Date(j.createdAt).toLocaleString("vi-VN")}`;

  const noteHtml = j.adminNote
    ? `<div style="font-size:12px;color:var(--muted);margin-top:8px;padding:6px 10px;background:rgba(255,255,255,.03);border-radius:6px"> ${escHtml(j.adminNote)}</div>`
    : "";

  return `
    <div class="admin-job-card" id="ajob-${j.id}">
      <div class="ajc-top">
        <div class="ajc-user">
          ${avatarHtml}
          <div>
            <div class="ajc-user-name">${escHtml(u.name || j.userId)}</div>
            <div class="ajc-user-email">${escHtml(u.email || "")}</div>
          </div>
        </div>
        <div class="ajc-info">
          <div class="ajc-model">${escHtml(j.modelTitle)}</div>
          <div class="ajc-badges">
            <span class="status ${s.cls}">${s.icon} ${s.label}</span>
            ${j.duration ? `<span class="db-dur-badge" style="font-size:11px;padding:2px 7px;border-radius:5px;background:var(--bg3);border:1px solid var(--border2);color:var(--muted)">${j.duration}</span>` : ""}
            <span style="font-size:11px;color:#fbbf24">−${j.coinCost}Q</span>
            ${eta ? `<span style="font-size:11px;font-weight:700;color:var(--cyan);background:rgba(34,211,238,.08);border:1px solid rgba(34,211,238,.2);border-radius:5px;padding:2px 8px">${eta}</span>` : ""}
          </div>
        </div>
      </div>
      ${progressBar}
      <div class="ajc-footer">
        <span class="ajc-time">${timeLabel} · ID: ${j.id}</span>
        <div class="ajc-actions">
          <input class="ajc-note-inp" id="note-${j.id}" placeholder="Ghi chú cho user..." value="${escHtml(j.adminNote || "")}"/>
          <button class="btn btn-sm" onclick="saveJobNote('${j.id}')">Lưu</button>
          ${j.status !== "done" && j.status !== "failed"
            ? `<button class="btn btn-sm btn-green" onclick="forceJobDone('${j.id}')"> Done</button>
               <button class="btn btn-sm btn-red" onclick="forceJobFail('${j.id}')"> Fail</button>`
            : ""}
        </div>
      </div>
      ${noteHtml}
    </div>`;
}

async function saveJobNote(jobId) {
  const noteEl = document.getElementById("note-" + jobId);
  const note   = noteEl ? noteEl.value.trim() : "";
  try {
    const res = await fetch(`/api/jobs/${jobId}/admin-note`, {
      method: "POST", headers: authHeaders(), body: JSON.stringify({ note })
    });
    if (res.status === 401) return handleUnauthorized();
    const data = await res.json();
    if (data.success) showToast(" Đã lưu ghi chú");
    else showToast(" " + (data.error || "Lỗi"), true);
  } catch (e) { showToast(" Lỗi kết nối", true); }
}

async function forceJobDone(jobId) {
  try {
    const res = await fetch(`/api/jobs/${jobId}/admin-note`, {
      method: "POST", headers: authHeaders(), body: JSON.stringify({ status: "done" })
    });
    if (res.status === 401) return handleUnauthorized();
    showToast(" Job đã được đánh dấu hoàn thành");
    loadAdminJobs();
  } catch (e) { showToast(" Lỗi kết nối", true); }
}

async function forceJobFail(jobId) {
  try {
    const res = await fetch(`/api/jobs/${jobId}/admin-note`, {
      method: "POST", headers: authHeaders(), body: JSON.stringify({ status: "failed" })
    });
    if (res.status === 401) return handleUnauthorized();
    showToast("Job đã được đánh dấu thất bại");
    loadAdminJobs();
  } catch (e) { showToast(" Lỗi kết nối", true); }
}

// Job tab filter
document.querySelectorAll(".job-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".job-tab").forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    currentJobStatus = tab.dataset.status;
    loadAdminJobs();
  });
});

// Job search filter
document.addEventListener("DOMContentLoaded", () => {
  const inp = document.getElementById("jobSearchInput");
  if (inp) {
    inp.addEventListener("input", () => {
      const q = inp.value.toLowerCase();
      if (!q) { renderAdminJobs(allAdminJobs); return; }
      const filtered = allAdminJobs.filter(j =>
        (j.modelTitle || "").toLowerCase().includes(q) ||
        (j.user?.name  || "").toLowerCase().includes(q) ||
        (j.user?.email || "").toLowerCase().includes(q) ||
        (j.userId      || "").toLowerCase().includes(q)
      );
      renderAdminJobs(filtered);
    });
  }
  const refreshBtn = document.getElementById("refreshJobsBtn");
  if (refreshBtn) refreshBtn.addEventListener("click", loadAdminJobs);
});

// ══════════════════ AFFILIATE TAB ══════════════════


let affAllUsers = [];

async function loadAffiliates() {
  try {
    const res = await fetch("/api/admin/users", { headers: authHeaders() });
    if (res.status === 401) return handleUnauthorized();
    const data = await res.json();
    if (!res.ok) throw Error(data.error || "Không tải được dữ liệu.");
    const all = data.users || [];
    // only show users who actually act as affiliates (referred someone or earned)
    affAllUsers = all.filter(u => u.affiliate &&
      ((u.affiliate.referredCount || 0) > 0 || (u.affiliate.earnings || 0) > 0 || (u.affiliate.withdrawable || 0) > 0));
    renderAffStats(all);
    renderAffiliates(affAllUsers);
  } catch (e) {
    document.getElementById('affTableBody').innerHTML = '<tr><td colspan="8" class="empty-msg">Không tải được dữ liệu. Hãy bấm Làm mới để thử lại.</td></tr>'; showToast('Không tải được dữ liệu. Hãy thử làm mới.',true);
  }
}

function renderAffStats(all) {
  const affiliates = all.filter(u => u.affiliate &&
    ((u.affiliate.referredCount || 0) > 0 || (u.affiliate.earnings || 0) > 0));
  const totalEarn = all.reduce((s, u) => s + (u.affiliate?.earnings || 0), 0);
  const totalPending = all.reduce((s, u) => s + (u.affiliate?.withdrawable || 0), 0);
  document.getElementById("affAdminStats").innerHTML = `
    <div class="aff-mini-card"><div class="v">${affiliates.length}</div><div class="l">Affiliate đang hoạt động</div></div>
    <div class="aff-mini-card"><div class="v">${totalEarn.toLocaleString()} <span class="coin-ic"></span></div><div class="l">Tổng hoa hồng đã phát sinh</div></div>
    <div class="aff-mini-card"><div class="v aff-withdrawable">${totalPending.toLocaleString()} <span class="coin-ic"></span></div><div class="l">Đang chờ chi trả</div></div>`;
}

function renderAffiliates(users) {
  const tb = document.getElementById("affTableBody");
  const empty = document.getElementById("affTableEmpty");
  if (!users.length) { tb.innerHTML = ""; empty.classList.remove("hidden"); return; }
  empty.classList.add("hidden");
  tb.innerHTML = users.map(u => {
    const a = u.affiliate || {};
    const rank = (a.earnings || 0) >= 1000 ? { c: "gold", t: "Vàng 15%" } : { c: "silver", t: "Bạc 10%" };
    const initial = (u.name || "?").trim().charAt(0).toUpperCase();
    const av = u.avatar
      ? `<img class="user-avatar" src="${u.avatar}" alt="">`
      : `<div class="user-avatar-placeholder">${initial}</div>`;
    const canPay = (a.withdrawable || 0) > 0;
    return `<tr>
      <td><div class="user-name-cell">${av}<div><div class="user-name-text">${escHtml(u.name || u.id)}</div><div class="user-email-text">${escHtml(u.email || "")}</div></div></div></td>
      <td><span class="aff-code-chip">${escHtml(u.referralCode || "—")}</span> <span class="aff-rank-pill ${rank.c}">${rank.t}</span></td>
      <td>${a.referredCount || 0} khách</td>
      <td>${(a.earnings || 0).toLocaleString()} <span class="coin-ic"></span></td>
      <td><span class="aff-withdrawable">${(a.withdrawable || 0).toLocaleString()}</span> <span class="coin-ic"></span></td>
      <td><button class="payout-btn" ${canPay ? "" : "disabled"} onclick="payoutAffiliate('${u.id}', ${a.withdrawable || 0})">${canPay ? "Đã chi trả" : "—"}</button></td>
    </tr>`;
  }).join("");
}

async function payoutAffiliate(userId, amount) {
  if (!confirm(`Xác nhận đã chi trả ${Number(amount).toLocaleString()} XU hoa hồng cho affiliate này?\nSố "khả dụng rút" sẽ về 0 (tổng hoa hồng vẫn được giữ để lưu lịch sử).`)) return;
  try {
    const res = await fetch(`/api/admin/users/${userId}/affiliate/payout`, {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({})
    });
    const data = await res.json();
    if (data.success) { showToast(` Đã đánh dấu chi trả ${data.paid.toLocaleString()} XU`); loadAffiliates(); }
    else showToast(data.error || "Không thể chi trả", true);
  } catch (e) {
    showToast("Lỗi kết nối", true);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const r = document.getElementById("refreshAffBtn");
  if (r) r.addEventListener("click", loadAffiliates);
  const s = document.getElementById("affSearchInput");
  if (s) s.addEventListener("input", () => {
    const q = s.value.toLowerCase().trim();
    renderAffiliates(affAllUsers.filter(u =>
      (u.name || "").toLowerCase().includes(q) ||
      (u.email || "").toLowerCase().includes(q) ||
      (u.referralCode || "").toLowerCase().includes(q)
    ));
  });
});

// ── DOWNLOADS (lịch sử tải video) ─────────────────────────────────────────────
let allDownloads = [];



function dlEsc(s){ return String(s==null?"":s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])); }

async function loadDownloads() {
  try {
    const res = await fetch("/api/download/admin/all", { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) throw Error(data.error || "Không tải được dữ liệu.");
    if (!data.success) throw Error(data.error || "Không tải được lịch sử.");
    allDownloads = data.downloads || [];
    renderDownloads(allDownloads);
  } catch (e) { document.getElementById('dlTableBody').innerHTML = '<tr><td colspan="8" class="empty-msg">Không tải được dữ liệu. Hãy bấm Làm mới để thử lại.</td></tr>'; showToast('Không tải được dữ liệu. Hãy thử làm mới.',true); }
}

function renderDlStats(list) {
  const row = document.getElementById("dlStatsRow");
  if (!row) return;
  const total = list.length;
  const done  = list.filter(d => d.status === "done").length;
  const failed= list.filter(d => d.status === "failed").length;
  const coins = list.filter(d => d.status === "done").reduce((s, d) => s + (d.coinCost || 0), 0);
  const card = (label, val, color) =>
    `<div class="job-stat-card"><div class="js-num" style="color:${color}">${val}</div><div class="js-label">${label}</div></div>`;
  row.innerHTML = card("Tổng lượt", total, "var(--white)") +
    card("Thành công", done, "var(--green)") +
    card("Thất bại", failed, "var(--pink)") +
    card("Q đã thu", coins, "var(--yellow)");
}

function renderDownloads(list) {
  renderDlStats(list);
  const body = document.getElementById("dlTableBody");
  const empty = document.getElementById("dlTableEmpty");
  if (!body) return;
  if (!list.length) { body.innerHTML = ""; if (empty) empty.classList.remove("hidden"); return; }
  if (empty) empty.classList.add("hidden");
  const statusBadge = (s) => {
    const m = { done: [" Xong", "var(--green)"], failed: [" Lỗi", "var(--pink)"], running: [" Đang tải", "var(--yellow)"] };
    const [t, c] = m[s] || [s, "var(--muted)"];
    return `<span style="color:${c};font-weight:600">${t}</span>`;
  };
  body.innerHTML = list.map(d => `
    <tr>
      <td><div style="font-weight:600">${dlEsc(d.userName)}</div><div style="font-size:11px;color:var(--dim)">${dlEsc(d.userEmail || "")}</div></td>
      <td style="max-width:220px"><a href="${dlEsc(d.url)}" target="_blank" style="color:var(--violet);font-size:12px;word-break:break-all">${dlEsc((d.url || "").slice(0, 60))}</a></td>
      <td>${dlEsc(d.quality)}</td>
      <td>${dlEsc(d.aspect)}</td>
      <td>${d.vietsub ? "" + (d.burnSub ? " (ghép)" : "") : "—"}</td>
      <td style="color:var(--yellow);font-weight:600">${d.coinCost || 0}</td>
      <td>${statusBadge(d.status)}${d.refunded ? '<div style="font-size:10px;color:var(--dim)">đã hoàn xu</div>' : ""}</td>
      <td style="font-size:12px;color:var(--muted)">${new Date(d.createdAt).toLocaleString("vi-VN")}</td>
    </tr>`).join("");
}

document.addEventListener("DOMContentLoaded", () => {
  const r = document.getElementById("refreshDlBtn");
  if (r) r.addEventListener("click", loadDownloads);
  const s = document.getElementById("dlSearchInput");
  if (s) s.addEventListener("input", () => {
    const q = s.value.toLowerCase().trim();
    renderDownloads(allDownloads.filter(d =>
      (d.userName || "").toLowerCase().includes(q) ||
      (d.userEmail || "").toLowerCase().includes(q) ||
      (d.url || "").toLowerCase().includes(q)
    ));
  });
});

// ── WITHDRAWALS + SETTINGS (admin) ────────────────────────────────────────────
let allWithdrawals = [];
let wdStatusFilter = "pending";



async function loadSettings() {
  try {
    const d = await (await fetch("/api/admin/settings", { headers: authHeaders() })).json();
    if (d.success) {
      document.getElementById("setBonus").value = d.settings.referralSignupBonus || 0;
      document.getElementById("setMinWd").value = d.settings.minWithdraw || 80;
    }
  } catch (e) {}
}

async function loadWithdrawals() {
  try {
    const url = wdStatusFilter ? "/api/admin/withdrawals?status=" + wdStatusFilter : "/api/admin/withdrawals";
    const d = await (await fetch(url, { headers: authHeaders() })).json();
    if (d.success) { allWithdrawals = d.withdrawals || []; renderWithdrawals(allWithdrawals); }
  } catch (e) {}
}

function renderWdStats(list) {
  const row = document.getElementById("wdStatsRow"); if (!row) return;
  const pending = list.filter(w => w.status === "pending").length;
  const approved = list.filter(w => w.status === "approved").length;
  const coins = list.filter(w => w.status === "approved").reduce((s, w) => s + (w.amount || 0), 0);
  const card = (l, v, c) => `<div class="job-stat-card"><div class="js-num" style="color:${c}">${v}</div><div class="js-label">${l}</div></div>`;
  row.innerHTML = card("Chờ duyệt", pending, "var(--yellow)") + card("Đã chi", approved, "var(--green)") + card("Q đã chi", coins, "var(--yellow)");
}

function renderWithdrawals(list) {
  renderWdStats(list);
  const body = document.getElementById("wdTableBody");
  const empty = document.getElementById("wdTableEmpty");
  if (!body) return;
  if (!list.length) { body.innerHTML = ""; if (empty) empty.classList.remove("hidden"); return; }
  if (empty) empty.classList.add("hidden");
  const badge = (s) => s === "approved" ? '<span style="color:var(--green);font-weight:600"> Đã chi</span>'
    : s === "rejected" ? '<span style="color:var(--pink);font-weight:600"> Từ chối</span>'
    : '<span style="color:var(--yellow);font-weight:600">Chờ</span>';
  body.innerHTML = list.map(w => `
    <tr>
      <td><div style="font-weight:600">${dlEsc(w.userName)}</div><div style="font-size:11px;color:var(--dim)">${dlEsc(w.userEmail||"")}</div></td>
      <td>${dlEsc(w.bank.bankName)}</td>
      <td style="font-family:monospace">${dlEsc(w.bank.accountNumber)}</td>
      <td>${dlEsc(w.bank.accountHolder)}</td>
      <td style="color:var(--yellow);font-weight:700">${w.amount}</td>
      <td>${badge(w.status)}</td>
      <td style="font-size:12px;color:var(--muted)">${new Date(w.createdAt).toLocaleString("vi-VN")}</td>
      <td>${w.status === "pending" ? `
        <button class="btn btn-sm btn-primary wd-approve" data-id="${w.id}">Duyệt</button>
        <button class="btn btn-sm btn-danger wd-reject" data-id="${w.id}">Từ chối</button>` : "—"}</td>
    </tr>`).join("");
}

document.addEventListener("DOMContentLoaded", () => {
  const save = document.getElementById("saveWithdrawalSettingsBtn");
  if (save) save.addEventListener("click", async () => {
    const body = { referralSignupBonus: document.getElementById("setBonus").value,
                   minWithdraw: document.getElementById("setMinWd").value };
    const d = await (await fetch("/api/admin/settings", { method: "POST", headers: authHeaders(), body: JSON.stringify(body) })).json();
    if (d.success) showToast(" Đã lưu cấu hình");
  });
  const refr = document.getElementById("refreshWdBtn");
  if (refr) refr.addEventListener("click", loadWithdrawals);
  document.querySelectorAll(".wd-tab").forEach(t => t.addEventListener("click", () => {
    document.querySelectorAll(".wd-tab").forEach(x => x.classList.remove("active"));
    t.classList.add("active"); wdStatusFilter = t.dataset.status; loadWithdrawals();
  }));
  const body = document.getElementById("wdTableBody");
  if (body) body.addEventListener("click", async (e) => {
    const ap = e.target.closest(".wd-approve"); const rj = e.target.closest(".wd-reject");
    if (ap) {
      if (!confirm("Xác nhận ĐÃ CHUYỂN tiền và duyệt yêu cầu này?")) return;
      const d = await (await fetch("/api/admin/withdrawals/" + ap.dataset.id + "/approve", { method: "POST", headers: authHeaders() })).json();
      if (d.success) { showToast(" Đã duyệt"); loadWithdrawals(); } else showToast(d.error || "Lỗi", true);
    } else if (rj) {
      const reason = prompt("Lý do từ chối (xu sẽ được hoàn lại cho user):", "");
      if (reason === null) return;
      const d = await (await fetch("/api/admin/withdrawals/" + rj.dataset.id + "/reject", { method: "POST", headers: authHeaders(), body: JSON.stringify({ reason }) })).json();
      if (d.success) { showToast("Đã từ chối & hoàn xu"); loadWithdrawals(); } else showToast(d.error || "Lỗi", true);
    }
  });
});


// ====== DEPLOY / DATABASE STATUS ======
async function loadDeployStatus() {
  const banner = document.getElementById("deployStatusBanner");
  const body = document.getElementById("deployStatusBody");
  if (!body) return;
  try {
    const res = await fetch("/api/admin/deploy-status", { headers: authHeaders() });
    if (res.status === 401) return handleUnauthorized();
    const data = await res.json();
    const sum = data.summary || {};
    const storage = data.storage || {};
    if (banner) {
      const ready = data.productionReady && Number(sum.errors || 0) === 0;
      const build = data.build || {};
      const buildText = `v${escHtml(build.version || data.packageVersion || "")} · ${escHtml(build.environment || "development")} · build ${escHtml(build.buildId || "local")} · schema ${escHtml(String(build.schemaVersion || "?"))}`;
      banner.innerHTML = ready
        ? ` <b>Deploy/database ổn:</b> ${escHtml(storage.mode || "storage OK")} · DB ${(Number(storage.dbSizeBytes||0)/1024).toFixed(1)} KB · ${buildText}`
        : ` <b>Còn thiếu trước khi public:</b> ${Number(sum.errors||0)} lỗi, ${Number(sum.warnings||0)} cảnh báo · ${buildText}. Chạy <code>npm run check:env</code> để kiểm tra ngoài terminal.`;
    }
    const checks = data.checks || [];
    body.innerHTML = checks.map(c => {
      const cls = c.status === "ok" ? "approved" : c.status === "warn" ? "pending" : "rejected";
      const label = escHtml(c.label || c.key || "Check");
      const msg = escHtml(c.message || "");
      const key = escHtml(c.key || "");
      const statusText = c.status === "ok" ? "OK" : c.status === "warn" ? "Cảnh báo" : "Thiếu/Lỗi";
      return `<tr><td><b>${label}</b><div class="user-email-text"><code>${key}</code></div></td><td><span class="status ${cls}">${statusText}</span></td><td style="font-size:12px;color:var(--muted)">${msg}</td></tr>`;
    }).join("");
  } catch (e) {
    if (banner) banner.textContent = "Không kiểm tra được trạng thái deploy/database.";
  }
}


// ====== API STATUS ======
async function loadApiStatus() {
  const banner = document.getElementById("apiStatusBanner");
  const stats = document.getElementById("apiStatsRow");
  const body = document.getElementById("apiStatusBody");
  const empty = document.getElementById("apiStatusEmpty");
  if (!body) return;
  try {
    const res = await fetch("/api/admin/api-status", { headers: authHeaders() });
    if (res.status === 401) return handleUnauthorized();
    const data = await res.json();
    const providers = data.providers || [];
    if (banner) {
      banner.innerHTML = data.demoMode
        ? " <b>Chế độ chờ nâng cấp:</b> chưa có API AI nào được cấu hình. User bấm tính năng AI sẽ nhận thông báo đang sửa chữa/nâng cấp và không bị trừ Coin."
        : ` <b>Đã có ${data.configured}/${data.total} provider được cấu hình.</b> Model thuộc provider có key sẽ chạy thật.`;
    }
    if (stats) {
      const configured = providers.filter(p => p.configured).length;
      const missing = providers.length - configured;
      const models = providers.reduce((sum, p) => sum + (p.modelCount || 0), 0);
      stats.innerHTML = `
        <div class="job-stat-card"><b>${configured}</b><span>API đã bật</span></div>
        <div class="job-stat-card"><b>${missing}</b><span>API chưa có key</span></div>
        <div class="job-stat-card"><b>${models}</b><span>Model trong cấu hình</span></div>
      `;
    }
    body.innerHTML = "";
    providers.forEach(p => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><b>${p.label}</b><div class="user-email-text">${p.id}</div></td>
        <td><code>${p.envKey || "—"}</code></td>
        <td>${(p.capabilities || []).join(", ") || "—"}</td>
        <td>${p.modelCount || 0}</td>
        <td><span class="status ${p.configured ? "approved" : "pending"}">${p.configured ? "Đã cấu hình" : "Chưa có key"}</span></td>
        <td>${p.website ? `<a href="${p.website}" target="_blank" rel="noopener" style="color:#c4b5fd">Mở</a>` : "—"}</td>
      `;
      body.appendChild(tr);
    });
    if (empty) empty.classList.toggle("hidden", providers.length > 0);
  } catch (e) {
    if (banner) banner.textContent = "Không tải được trạng thái API.";
    if (empty) empty.classList.remove("hidden");
  }
}


async function loadUsageLimits() {
  const banner = document.getElementById("usageLimitsBanner");
  const body = document.getElementById("usageLimitsBody");
  if (!body) return;
  try {
    const res = await fetch("/api/admin/usage-limits", { headers: authHeaders() });
    if (res.status === 401) return handleUnauthorized();
    const data = await res.json();
    const l = data.limits || {};
    const u = data.usage || {};
    const enabled = [l.maxAiVideoPerDay,l.maxAiVideoPerMonth,l.maxTtsCharsPerDay,l.maxTtsCharsPerMonth,l.maxFallbackPerDay,l.maxFallbackPerMonth,l.maxDailyCostUsd,l.maxMonthlyCostUsd].some(v => Number(v) > 0);
    if (banner) {
      banner.innerHTML = enabled
        ? " <b>Giới hạn chi phí đang bật:</b> hệ thống sẽ tự chặn khi vượt lượt/ngân sách ngày hoặc tháng."
        : " <b>Chưa bật giới hạn chi phí:</b> thêm MAX_* vào .env để tránh user spam API làm tốn tiền.";
    }
    function cell(current, max, suffix="") {
      const has = Number(max) > 0;
      const pct = has ? Math.min(100, Math.round((Number(current)||0) / Number(max) * 100)) : 0;
      return `<b>${Number(current||0).toLocaleString()}${suffix}</b>${has ? ` / ${Number(max).toLocaleString()}${suffix}<div style="height:6px;border-radius:99px;background:rgba(255,255,255,.08);margin-top:6px;overflow:hidden"><span style="display:block;height:100%;width:${pct}%;background:linear-gradient(90deg,#7c3aed,#22d3ee)"></span></div>` : ` <span style="color:var(--muted)">/ không giới hạn</span>`}`;
    }
    const rows = [
      ["AI video thật", cell(u.aiVideoToday, l.maxAiVideoPerDay), cell(u.aiVideoMonth, l.maxAiVideoPerMonth), "MAX_AI_VIDEO_PER_DAY / MONTH", "Đếm job video chạy API thật, demo không tính."],
      ["TTS ký tự", cell(u.ttsCharsToday, l.maxTtsCharsPerDay), cell(u.ttsCharsMonth, l.maxTtsCharsPerMonth), "MAX_TTS_CHARS_PER_DAY / MONTH", "Đếm ký tự TTS đã tạo thành công."],
      ["Fallback tải video", cell(u.fallbackToday, l.maxFallbackPerDay), cell(u.fallbackMonth, l.maxFallbackPerMonth), "MAX_FALLBACK_DOWNLOADS_PER_DAY / MONTH", "Chỉ tính khi dùng API dự phòng cho Douyin/Bilibili/link khó."],
      ["Ước tính chi phí API", cell((u.apiCostUsdToday||0).toFixed(2), l.maxDailyCostUsd, " USD"), cell((u.apiCostUsdMonth||0).toFixed(2), l.maxMonthlyCostUsd, " USD"), "MAX_DAILY_API_COST_USD / MAX_MONTHLY_API_COST_USD", "Ước tính theo model, TTS và fallback. Dùng để chống vượt ngân sách."],
    ];
    body.innerHTML = rows.map(r => `<tr><td><b>${r[0]}</b></td><td>${r[1]}</td><td>${r[2]}</td><td><code>${r[3]}</code></td><td style="font-size:12px;color:var(--muted)">${r[4]}</td></tr>`).join("");
  } catch (e) {
    if (banner) banner.textContent = "Không kiểm tra được giới hạn chi phí.";
  }
}


async function loadDownloaderStatus() {
  const banner = document.getElementById("downloaderStatusBanner");
  const body = document.getElementById("downloaderStatusBody");
  if (!body) return;
  try {
    const res = await fetch("/api/admin/downloader-status", { headers: authHeaders() });
    if (res.status === 401) return handleUnauthorized();
    const data = await res.json();
    const fb = data.fallback || {};
    if (banner) {
      banner.innerHTML = data.ready
        ? " <b>Smart Downloader OK:</b> yt-dlp và ffmpeg đã sẵn sàng." + (fb.configured ? "<br> <b>Fallback API:</b> đã cấu hình, sẽ tự dùng khi yt-dlp fail." : "<br><small>Fallback API chưa cấu hình; link khó vẫn nên dùng cookies.txt.</small>")
        : (fb.configured
          ? " <b>yt-dlp/ffmpeg chưa sẵn sàng</b> nhưng Fallback API đã cấu hình. Web vẫn có thể thử tải bằng fallback."
          : " <b>Downloader chưa sẵn sàng:</b> " + escHtml(data.message || "Thiếu yt-dlp/ffmpeg") + "<br><small>Windows: <code>winget install yt-dlp.yt-dlp</code> và <code>winget install Gyan.FFmpeg</code>, rồi restart VS Code/server. Hoặc cấu hình <code>FALLBACK_DOWNLOADER_API_URL</code>.</small>");
    }
    const rows = [data.ytdlp, data.ffmpeg].filter(Boolean);
    let html = rows.map(t => `
      <tr>
        <td><b>${escHtml(t.name)}</b></td>
        <td><code>${escHtml(t.bin || "—")}</code></td>
        <td>${escHtml(t.version || "—")}</td>
        <td><span class="status ${t.ok ? "approved" : "rejected"}">${t.ok ? "OK" : "Thiếu/lỗi"}</span></td>
        <td style="font-size:12px;color:var(--muted)">${escHtml(t.ok ? "Sẵn sàng" : (t.message || "Không chạy được"))}</td>
      </tr>`).join("");
    html += `
      <tr>
        <td><b>Fallback API</b></td>
        <td><code>${escHtml(fb.url || "FALLBACK_DOWNLOADER_API_URL")}</code></td>
        <td>${fb.hasKey ? "Có key" : "—"}</td>
        <td><span class="status ${fb.configured ? "approved" : "pending"}">${fb.configured ? "Đã bật" : "Chưa bật"}</span></td>
        <td style="font-size:12px;color:var(--muted)">${fb.configured ? "Tự thử khi yt-dlp fail hoặc khi thiếu tool." : "Tuỳ chọn: dùng API tải video bên ngoài để tăng tỉ lệ link khó."}</td>
      </tr>`;
    body.innerHTML = html;
  } catch (e) {
    if (banner) banner.textContent = "Không kiểm tra được downloader.";
  }
}

// ── Gom nhóm tab (3 ô): bấm nhóm → hiện tab con của nhóm đó + chọn tab đầu ──────
document.addEventListener("DOMContentLoaded", () => {
  const groups = document.querySelectorAll(".group-tab");
  groups.forEach(g => g.addEventListener("click", () => {
    const grp = g.dataset.group;
    groups.forEach(x => x.classList.toggle("active", x === g));
    document.querySelectorAll(".main-tabs[data-group]").forEach(row => {
      row.classList.toggle("hidden", row.dataset.group !== grp);
    });
    // Chọn tab con đầu tiên của nhóm để hiện nội dung ngay
    const firstTab = document.querySelector(`.main-tabs[data-group="${grp}"] .main-tab`);
    if (firstTab) firstTab.click();
  }));

  // Nút Reset thống kê
  const rb = document.getElementById("resetStatsBtn");
  if (rb) rb.addEventListener("click", async () => {
    if (!confirm("Reset thống kê sẽ đưa 'Coin đã cấp' và 'Doanh thu' về 0 (chuyển các yêu cầu đã xử lý vào kho lưu trữ).\n\nSỐ DƯ COIN CỦA NGƯỜI DÙNG KHÔNG BỊ ẢNH HƯỞNG.\n\nTiếp tục?")) return;
    try {
      const res = await fetch("/api/admin/reset-stats", { method: "POST", headers: authHeaders(), body: JSON.stringify({}) });
      if (res.status === 401) return handleUnauthorized();
      const data = await res.json();
      if (data.success) { showToast(` Đã reset thống kê (lưu trữ ${data.archived} yêu cầu)`); loadStats(); loadRequests(); }
      else showToast(" " + (data.error || "Lỗi"), true);
    } catch (e) { showToast(" Lỗi kết nối", true); }
  });
});
