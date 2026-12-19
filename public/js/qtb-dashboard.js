(()=>{if(!document.querySelector('script[data-threads-notice]')){const s=document.createElement('script');s.src='/js/qtb-threads-job-notice.js?v=1.0.21';s.dataset.threadsNotice='1';s.defer=true;document.head.append(s)}})();
(() => {
  'use strict';

  const routes = {
    '/download.html': ['download', 'Tải video', 'Nhập nguồn và chuyển sang xử lý video.'],
    '/tts.html': ['tts', 'Giọng đọc AI', 'Chuyển văn bản thành giọng đọc và xuất âm thanh.'],
    '/vietsub.html': ['vietsub', 'Vietsub & chia video', 'Nghe, dịch, chia phần và xuất video ngắn.'],
    '/background.html': ['background', 'Khung nền', 'Căn khung dọc và áp dụng cho toàn bộ phần video.'],
    '/music.html': ['music', 'Audio Studio', 'Âm thanh, nhạc nền, mix video và các công cụ audio trong một nơi.'],
    '/video60.html': ['video60', 'Creator Studio', 'Chọn template, tạo storyboard, xem trước từng cảnh và xuất video.'],
    '/html-video.html': ['html-video', 'HTML → MP4 Studio', 'Dựng nhiều cảnh, thêm ảnh và chữ, xuất video MP4.'],
    '/threads.html': ['threads', 'Threads City', 'Ảnh chụp Threads trên clip nền chuyển động.'],
    '/history.html': ['jobs', 'Công việc của tôi', 'Theo dõi các tác vụ đang chạy và tải kết quả.'],
    '/settings.html': ['settings', 'Cài đặt', 'Lưu các thiết lập mặc định của bạn.']
  };

  const path = location.pathname === '/' ? '/download.html' : location.pathname;
  const current = routes[path] || ['home', document.title, 'QTB.AI'];
  document.body.classList.add('qtb-dashboard-page', `qtb-route-${current[0]}`);

  const main = document.querySelector('.wrap,.history-page,.qtb-page-content');
  if (main) main.classList.add('qtb-dashboard-main');

  const nav = [
    ['download', 'Tải video', '/download.html'],
    ['vietsub', 'Vietsub', '/vietsub.html'],
    ['tts', 'Giọng đọc AI', '/tts.html'],
    ['music', 'Audio Studio', '/music.html'],
    ['video60', 'Creator Studio', '/video60.html'],
    ['html-video', 'HTML → MP4', '/html-video.html'],
    ['threads', 'Threads City', '/threads.html'],
    ['jobs', 'Công việc', '/history.html'],
    ['settings', 'Cài đặt', '/settings.html']
  ];

  const sidebar = document.createElement('aside');
  sidebar.className = 'qtb-sidebar';
  sidebar.innerHTML = `
    <a class="qtb-brand" href="/download.html" aria-label="QTB.AI">
      <img src="/images/qtb-logo.svg?v=2.23.0" alt="" width="42" height="30">
      <span>QTB.AI</span>
    </a>
    <nav class="qtb-nav">${nav.map(([id,label,href]) => `<a class="${id === current[0] ? 'active' : ''}" href="${href}">${label}</a>`).join('')}</nav>
    <div class="qtb-sidebar-bottom">
      <a href="/coin-topup.html" class="qtb-balance" id="qtbBalance">Nạp Coin</a>
      <small>© 2026 QTB.AI</small>
    </div>`;

  const header = document.createElement('header');
  header.className = 'qtb-header';
  header.innerHTML = `
    <button class="qtb-menu" type="button" aria-label="Mở menu">Menu</button>
    <div class="qtb-heading"><h1>${current[1]}</h1><p>${current[2]}</p></div>
    <div class="qtb-account"><span class="qtb-worker-dot" title="Worker nền"></span><span id="qtbUserName">Khách</span></div>`;

  document.body.prepend(header);
  document.body.prepend(sidebar);

  header.querySelector('.qtb-menu').addEventListener('click', () => document.body.classList.toggle('qtb-sidebar-open'));
  document.addEventListener('click', (event) => {
    if (innerWidth <= 820 && !event.target.closest('.qtb-sidebar,.qtb-menu')) document.body.classList.remove('qtb-sidebar-open');
  });

  fetch('/auth/me').then(r => r.json()).then(data => {
    if (!data.loggedIn || !data.user) return;
    const name = data.user.name || data.user.email || 'Người dùng';
    const nameNode = document.getElementById('qtbUserName');
    if (nameNode) nameNode.textContent = name;
    const balanceNode = document.getElementById('qtbBalance');
    if (balanceNode && data.balance != null) balanceNode.textContent = `${Number(data.balance).toLocaleString('vi-VN')} xu`;
    const legacyBalance = document.getElementById('bal');
    if (legacyBalance && data.balance != null) legacyBalance.textContent = `${Number(data.balance).toLocaleString('vi-VN')} xu`;
  }).catch(() => {});

  if (current[0] === 'vietsub') applyBackgroundPreset();

  function applyBackgroundPreset() {
    let preset = null;
    try {
      preset = JSON.parse(localStorage.getItem('qtb_background_preset') || 'null');
    } catch (_) {}
    setTimeout(() => {
      const resize = document.getElementById('ckResize');
      if (resize) resize.checked = !!preset && preset.verticalOn !== false;
      if (!preset) return;
      const setValue = (id, value) => { const node = document.getElementById(id); if (node && value != null) node.value = String(value); };
      const aspectSizes = { '9:16': [1080, 1920], '1:1': [1080, 1080], '4:5': [1080, 1350], '16:9': [1920, 1080] };
      const size = aspectSizes[preset.aspect] || aspectSizes['9:16'];
      setValue('resizeW', size[0]);
      setValue('resizeH', size[1]);
      setValue('resizeBg', preset.mode === 'blur' ? 'blur' : 'black');
      setValue('bgBlurStrength', preset.blur || 'medium');
      setValue('frameSubjectX', Number.isFinite(Number(preset.subjectX)) ? Number(preset.subjectX) : 50);
      setValue('frameSubjectY', Number.isFinite(Number(preset.subjectY)) ? Number(preset.subjectY) : 50);
      setValue('frameCropMode', preset.layoutMode === 'fit' ? 1 : 0);
      setValue('frameLayoutMode', preset.layoutMode === 'fit' ? 'fit' : 'fill');
      setValue('frameZoom', Number.isFinite(Number(preset.zoom)) ? Number(preset.zoom) : 100);
      const blurZoom = document.getElementById('bgBlurZoom');
      if (blurZoom) blurZoom.checked = preset.blurZoom !== false;
      const keep = document.getElementById('keepAR');
      if (keep) keep.checked = true;
      window.dispatchEvent(new CustomEvent('qtb:background-preset-applied', { detail: preset }));
      if (typeof window.updateBadges === 'function') window.updateBadges();
      if (typeof window.calcCost === 'function') window.calcCost();
      if (typeof window.saveVietsubDraft === 'function') window.saveVietsubDraft();
    }, 120);
  }
})();
