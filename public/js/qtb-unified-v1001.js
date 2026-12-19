/* Shared native dropdown behaviour: keyboard, touch, outside click. */
(() => {
  'use strict';
  const menus = () => Array.from(document.querySelectorAll('details.unified-menu'));
  document.addEventListener('toggle', event => {
    if (!event.target.matches?.('details.unified-menu') || !event.target.open) return;
    menus().forEach(menu => { if (menu !== event.target) menu.open = false; });
  }, true);
  document.addEventListener('click', event => {
    menus().forEach(menu => {
      if (!menu.contains(event.target) || event.target.closest('.unified-menu-items a,.unified-menu-items button')) menu.open = false;
    });
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    menus().filter(menu => menu.open).forEach(menu => {
      const contained = menu.contains(document.activeElement);
      menu.open = false;
      if (contained) menu.querySelector('summary')?.focus();
    });
  });
})();

/* Production UX: lightweight connection status shared by all unified pages. */
(() => {
  'use strict';
  const ID = 'qtbNetworkStatus';
  const ensure = () => {
    let el = document.getElementById(ID);
    if (el) return el;
    el = document.createElement('div');
    el.id = ID;
    el.className = 'qtb-network-status';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.hidden = true;
    document.body.appendChild(el);
    return el;
  };
  let onlineTimer = 0;
  const render = () => {
    if (!document.body) return;
    const el = ensure();
    clearTimeout(onlineTimer);
    if (navigator.onLine === false) {
      el.textContent = 'Mất kết nối mạng · thay đổi cục bộ vẫn được giữ nếu trang hỗ trợ autosave';
      el.dataset.state = 'offline';
      el.hidden = false;
      document.documentElement.dataset.qtbNetwork = 'offline';
      return;
    }
    delete document.documentElement.dataset.qtbNetwork;
    if (el.dataset.state === 'offline') {
      el.textContent = 'Đã kết nối lại';
      el.dataset.state = 'online';
      el.hidden = false;
      onlineTimer = window.setTimeout(() => { el.hidden = true; el.dataset.state = ''; }, 2200);
    } else {
      el.hidden = true;
      el.dataset.state = '';
    }
  };
  window.addEventListener('offline', render);
  window.addEventListener('online', render);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render, { once: true });
  else render();
})();
