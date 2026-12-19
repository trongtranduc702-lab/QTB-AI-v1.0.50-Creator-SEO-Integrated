// ====== Configuration ======
const QR_PAYMENT_METHODS = {
  agribank: { id:"agribank", label:"Agribank", title:"Agribank · 8888816429510", hint:"VietQR · Napas 24/7", bankName:"Agribank", accountNumber:"8888816429510", accountOwner:"TRAN DUC TRONG", qrImage:"images/qr-agribank.jpg" },
  techcombank: {
    id: "techcombank",
    label: "Techcombank",
    title: "Techcombank · 8888 8510 51",
    hint: "VietQR · Napas 24/7",
    bankName: "Techcombank",
    accountNumber: "8888851051",
    accountOwner: "TRAN DUC TRONG",
    qrImage: "images/qr-techcombank.png"
  }
};

let selectedQrMethod = QR_PAYMENT_METHODS.agribank;

let PACKAGES = [
  { id: "p500", coins: 80, amount: 50000, price: 50000, priceLabel: "50.000đ", transferNote: "NAPCOIN80" },
  { id: "p1000", coins: 210, amount: 100000, price: 100000, priceLabel: "100.000đ", transferNote: "NAPCOIN210" },
  { id: "p3000", coins: 330, amount: 300000, price: 300000, priceLabel: "300.000đ", transferNote: "NAPCOIN330" },
  { id: "p5000", coins: 550, amount: 500000, price: 500000, priceLabel: "500.000đ", transferNote: "NAPCOIN550" },
  { id: "p10000", coins: 1400, amount: 1000000, price: 1000000, priceLabel: "1.000.000đ", transferNote: "NAPCOIN1400" }
];

async function loadServerTopupPackages() {
  try {
    const res = await fetch("/api/topup-requests/packages", { headers: { Accept: "application/json" } });
    const data = await res.json();
    if (!res.ok || !data.success || !Array.isArray(data.packages) || !data.packages.length) return;
    PACKAGES = data.packages.map(pkg => ({
      ...pkg,
      price: Number(pkg.amount) || 0,
      amount: Number(pkg.amount) || 0
    }));
  } catch (err) {
    console.warn("Không tải được bảng giá từ server, dùng bảng giá dự phòng.", err);
  }
}

let selectedPackage = null;

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
function safeImageUrl(value) {
  const url = String(value || "").trim();
  return /^(?:https:\/\/|\/)/i.test(url) ? url : "";
}


function renderAdminAccess(allowed) {
  const visible = allowed === true;
  const nav = document.getElementById("navAdminLink");
  const home = document.getElementById("homeAdminAccess");
  if (nav) nav.classList.toggle("hidden", !visible);
  if (home) home.classList.toggle("hidden", !visible);
}

// ====== Auth state ======
let currentUser = null; // { userId, name, email, avatar } or null

async function loadAuthState() {
  // Hiện kết quả đăng nhập trả về từ Google (?login=success | ?login=fail&reason=...)
  try {
    const params = new URLSearchParams(window.location.search);
    const login = params.get("login");
    if (login === "fail") {
      const reasonMap = {
        redirect_uri_mismatch: "Redirect URI trên Google Console không khớp với CALLBACK_URL trong .env. Hãy chỉnh cho trùng tuyệt đối.",
        access_denied: "Bạn chưa cấp quyền, hoặc Gmail của bạn chưa được thêm vào 'Test users' trên màn hình đồng ý OAuth.",
        invalid_client: "Sai GOOGLE_CLIENT_ID hoặc GOOGLE_CLIENT_SECRET.",
        no_user: "Không lấy được thông tin tài khoản Google.",
      };
      const reason = params.get("reason") || "";
      const msg = reasonMap[reason] || ("Lý do: " + (reason || "không rõ"));
      alert("Đăng nhập Google thất bại.\n" + msg);
    }
    if (login) {
      // Xoá tham số khỏi URL cho sạch
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  } catch (e) { /* ignore */ }

  try {
    const res = await fetch("/auth/me", { cache: "no-store" });
    const data = await res.json();
    if (data.loggedIn && data.user) {
      currentUser = data.user;
      renderUserNav(currentUser);
      renderAdminAccess(data.adminAccess === true);
    } else {
      currentUser = null;
      renderGuestNav();
      renderAdminAccess(false);
    }
  } catch (e) {
    currentUser = null;
    renderGuestNav();
    renderAdminAccess(false);
  }
}

function getUserId() {
  return currentUser ? currentUser.userId : "guest";
}

function renderUserNav(user) {
  const loginBtn = document.getElementById("navLoginBtn");
  const userInfo = document.getElementById("navUserInfo");
  const userAvatar = document.getElementById("navUserAvatar");
  const userName = document.getElementById("navUserName");
  const userBalance = document.getElementById("navUserBalance");

  if (loginBtn) loginBtn.classList.add("hidden");
  if (userInfo) userInfo.classList.remove("hidden");
  if (userAvatar) {
    if (user.avatar) {
      userAvatar.src = user.avatar;
      userAvatar.style.display = "block";
    } else {
      userAvatar.style.display = "none";
    }
  }
  if (userName) userName.textContent = user.name || user.email || "Người dùng";
  // Load balance
  loadNavBalance();
}

async function loadNavBalance() {
  if (!currentUser) return;
  try {
    const res = await fetch(`/api/users/${currentUser.userId}/balance`);
    const data = await res.json();
    const el = document.getElementById("navUserBalance");
    if (el) el.innerHTML = (data.balance ?? 0).toLocaleString() + " <span class=\"coin-ic\"></span>";
  } catch (e) {}
}

function renderGuestNav() {
  const loginBtn = document.getElementById("navLoginBtn");
  const userInfo = document.getElementById("navUserInfo");
  if (loginBtn) loginBtn.classList.remove("hidden");
  if (userInfo) userInfo.classList.add("hidden");
}

// ====== Toast ======
let toastTimer = null;
function showToast(msg, isError) {
  const t = document.getElementById("coinToast");
  if (!t) return;
  t.textContent = msg;
  t.classList.toggle("error", !!isError);
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3500);
}


// ====== Single verified payment method ======
function ensureQrMethodSelector() {
  const host = document.getElementById("coinQrMethodGrid");
  if (!host) return;
  host.replaceChildren();
  for(const method of Object.values(QR_PAYMENT_METHODS)){
    const button=document.createElement('button');button.type='button';button.className='qr-method-card';button.dataset.qrMethod=method.id;button.setAttribute('aria-pressed',String(method.id===selectedQrMethod.id));
    const icon=document.createElement('span');icon.className='qr-method-logo';icon.textContent=method.id==='agribank'?'AGB':'TCB';const label=document.createElement('span');const name=document.createElement('b');name.textContent=method.label;const sub=document.createElement('em');sub.textContent='VietQR · Napas 24/7';label.append(name,sub);button.append(icon,label);button.classList.toggle('selected',method.id===selectedQrMethod.id);button.addEventListener('click',()=>selectQrMethod(method.id));host.append(button);
  }
}

function selectQrMethod(id) {
  selectedQrMethod = QR_PAYMENT_METHODS[id] || QR_PAYMENT_METHODS.agribank;
  document.querySelectorAll(".qr-method-card").forEach(btn => {
    const selected=btn.dataset.qrMethod === selectedQrMethod.id;btn.classList.toggle("selected",selected);btn.setAttribute("aria-pressed",String(selected));
  });
  applyQrMethodToForm();
}

function applyQrMethodToForm() {
  const method = selectedQrMethod;
  const qrTitle = document.getElementById("coinQrTitle");
  const qrHint = document.getElementById("coinQrHint");
  const bank = document.getElementById("coinBankName");
  const account = document.getElementById("coinBankAccount");
  const owner = document.getElementById("coinBankOwner");
  const img = document.getElementById("coinQrImage");
  if (qrTitle) qrTitle.textContent = method.title;
  if (qrHint) qrHint.textContent = method.hint;
  if (bank) bank.textContent = method.bankName;
  if (account) account.textContent = method.accountNumber;
  if (owner) owner.textContent = method.accountOwner;
  if (img) {
    img.src = method.qrImage;
    img.alt = "QR thanh toán " + method.label;
    const link=document.getElementById("coinQrLarge");if(link)link.href=method.qrImage;
  }
}

// ====== Render packages ======
function renderCoinPackages() {
  const grid = document.getElementById("coinPackageGrid");
  if (!grid) return;
  grid.innerHTML = "";
  PACKAGES.filter(pkg => (pkg.kind || "coin") === "coin").forEach(pkg => {
    const card = document.createElement("div");
    card.className = "coin-package-card";
    card.dataset.id = pkg.id;
    card.innerHTML = `
      <div class="pc-coin-mark">Q</div>
      <div class="pc-coins">${pkg.coins.toLocaleString()} Coin</div>
      <div class="pc-price">${pkg.price.toLocaleString()} VND</div>
      ${pkg.popular ? `<div class="pc-bonus">Phổ biến</div>` : ""}
    `;
    card.addEventListener("click", () => selectCoinPackage(pkg, card));
    grid.appendChild(card);
  });
}

function selectCoinPackage(pkg, cardEl) {
  selectedPackage = pkg;
  document.querySelectorAll(".coin-package-card").forEach(c => c.classList.remove("selected"));
  cardEl.classList.add("selected");

  const form = document.getElementById("coinTopupForm");
  form.classList.add("show");

  document.getElementById("coinTopupAmount").textContent = pkg.price.toLocaleString() + " VND";
  document.getElementById("coinSelectedAmount").value = pkg.coins + " Coin";
  applyQrMethodToForm();

  // Nội dung CK dạng NAPCOIN<số Credits>, vd 80 Credits -> NAPCOIN80
  const note = pkg.transferNote || `NAPCOIN${pkg.coins}`;
  document.getElementById("coinTransferNote").textContent = note;

  form.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// ====== Submit top-up request ======
function bindCoinForm() {
  const form = document.getElementById("coinConfirmForm");
  if (!form) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    if (!currentUser) {
      showToast("⚠️ Vui lòng đăng nhập bằng Gmail trước khi nạp Coin.", true);
      return;
    }
    if (!selectedPackage) return;

    const transactionRef = document.getElementById("coinTransactionRef").value.trim();
    if (!transactionRef) return;

    const payload = {
      userId: currentUser.userId,
      packageId: selectedPackage.id,
      coins: selectedPackage.coins,
      amount: selectedPackage.amount || selectedPackage.price,
      transactionRef,
      note: document.getElementById("coinTransferNote").textContent,
      qrMethod: selectedQrMethod.label
    };

    try {
      const res = await fetch("/api/topup-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        showToast("✅ Yêu cầu nạp Coin đã được gửi. Vui lòng chờ admin duyệt.");
        document.getElementById("coinTransactionRef").value = "";
        loadCoinHistory();
      } else {
        showToast("❌ Có lỗi xảy ra: " + (data.error || "unknown"), true);
      }
    } catch (err) {
      console.error(err);
      showToast("❌ Không thể gửi yêu cầu. Vui lòng thử lại.", true);
    }
  });
}

// ====== Load balance and history ======
async function loadCoinBalance() {
  if (!currentUser) {
    const el = document.getElementById("coinBalanceAmount");
    if (el) el.textContent = "—";
    return;
  }
  try {
    const res = await fetch(`/api/users/${currentUser.userId}/balance`);
    const data = await res.json();
    const el = document.getElementById("coinBalanceAmount");
    if (el) el.textContent = (data.balance ?? 0).toLocaleString();
  } catch (err) {
    console.error(err);
  }
}

async function loadCoinHistory() {
  const tbody = document.querySelector("#coinHistoryTable tbody");
  const empty = document.getElementById("coinHistoryEmpty");
  const loginMsg = document.getElementById("coinHistoryLoginMsg");

  if (!currentUser) {
    if (tbody) tbody.innerHTML = "";
    if (empty) empty.classList.add("hidden");
    if (loginMsg) loginMsg.classList.remove("hidden");
    return;
  }
  if (loginMsg) loginMsg.classList.add("hidden");

  try {
    const res = await fetch(`/api/users/${currentUser.userId}/history`);
    const data = await res.json();
    if (!tbody) return;
    tbody.innerHTML = "";
    const history = data.history || [];
    if (!history.length) {
      if (empty) empty.classList.remove("hidden");
      return;
    }
    if (empty) empty.classList.add("hidden");
    const statusMap = {
      pending: { cls: "st-pending", label: "Đang chờ" },
      approved: { cls: "st-approved", label: "Đã duyệt" },
      rejected: { cls: "st-rejected", label: "Từ chối" }
    };
    history.forEach(item => {
      const s = statusMap[item.status] || statusMap.pending;
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${new Date(item.createdAt).toLocaleString("vi-VN")}</td>
        <td>${item.coins.toLocaleString()}</td>
        <td>${escapeHtml(item.transactionRef)}<br><span style="color:#60a5fa;font-size:11px">${escapeHtml(item.qrMethod || "QR 1")}</span></td>
        <td class="${s.cls}">${s.label}</td>
      `;
      tbody.appendChild(tr);
    });
  } catch (err) {
    console.error(err);
  }
}

// ====== User Profile Panel ======
function renderUserProfile() {
  const panel = document.getElementById("userProfilePanel");
  if (!panel) return;

  if (!currentUser) {
    panel.innerHTML = `
      <div class="profile-login-prompt">
        <div class="profile-avatar-placeholder">👤</div>
        <p>Đăng nhập để xem thông tin tài khoản</p>
        <a href="/auth/google" class="btn-google-login">
          <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
          Đăng nhập với Gmail
        </a>
      </div>
    `;
    return;
  }

  panel.innerHTML = `
    <div class="profile-card">
      <div class="profile-avatar-wrap">
        ${safeImageUrl(currentUser.avatar)
          ? `<img src="${escapeHtml(safeImageUrl(currentUser.avatar))}" alt="avatar" class="profile-avatar-img"/>`
          : `<div class="profile-avatar-placeholder-icon">👤</div>`}
      </div>
      <div class="profile-info">
        <div class="profile-name">${escapeHtml(currentUser.name || "Người dùng")}</div>
        <div class="profile-email">${escapeHtml(currentUser.email || "")}</div>
        <div class="profile-balance-row">
          <span>Số dư:</span>
          <span class="profile-balance-val" id="profileBalanceVal">…</span>
        </div>
      </div>
      <button class="btn-logout-small" id="profileLogoutBtn">Đăng xuất</button>
    </div>
  `;

  // Load balance into profile
  fetch(`/api/users/${currentUser.userId}/balance`)
    .then(r => r.json())
    .then(d => {
      const el = document.getElementById("profileBalanceVal");
      if (el) el.innerHTML = (d.balance ?? 0).toLocaleString() + " <span class=\"coin-ic\"></span>";
    }).catch(() => {});

  document.getElementById("profileLogoutBtn")?.addEventListener("click", async () => {
    await fetch("/auth/logout", { method: "POST" });
    currentUser = null;
    renderGuestNav();
    renderUserProfile();
    showToast("Đã đăng xuất.");
  });
}

// ====== Modal open/close ======
window.openCoinModal = function () {
  const overlay = document.getElementById("coinModal");
  if (!overlay) return;
  overlay.classList.add("open");
  document.body.style.overflow = "hidden";
  loadCoinBalance();
  loadCoinHistory();
};

window.closeCoinModal = function () {
  const overlay = document.getElementById("coinModal");
  if (!overlay) return;
  overlay.classList.remove("open");
  document.body.style.overflow = "";
};

// ====== Init ======
document.addEventListener("DOMContentLoaded", async () => {
  await Promise.all([loadAuthState(), loadServerTopupPackages()]);
  renderUserProfile();
  ensureQrMethodSelector();
  renderCoinPackages();
  bindCoinForm();
  applyQrMethodToForm();

  const overlay = document.getElementById("coinModal");
  const closeBtn = document.getElementById("coinModalClose");
  if (closeBtn) closeBtn.addEventListener("click", window.closeCoinModal);
  if (overlay) {
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) window.closeCoinModal();
    });
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") window.closeCoinModal();
  });

  // Login button
  const loginBtn = document.getElementById("navLoginBtn");
  if (loginBtn) {
    loginBtn.addEventListener("click", () => {
      window.location.href = "/auth/google";
    });
  }

  // Logout from nav
  document.getElementById("navLogoutBtn")?.addEventListener("click", async () => {
    await fetch("/auth/logout", { method: "POST" });
    window.location.reload();
  });
});
