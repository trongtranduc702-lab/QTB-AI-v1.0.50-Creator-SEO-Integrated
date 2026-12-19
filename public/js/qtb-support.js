/* Local, bounded diagnostic reports. No automatic upload, body capture or retries. */
(function (w) {
  'use strict';
  if (w.QTBSupport) return;
  var rows = [], panel, output, statusText, step = 'opened';
  var scripts = ["/js/qtb-release-manager.js", "/js/qtb-smart-asset-matcher-v1036.js", "/js/qtb-production-v1042.js", "/js/qtb-v235-realtime.js", "/js/qtb-creator-easy-edit-v103.js", "/js/qtb-studio-minimal.js", "/js/frame-geometry.js", "/js/qtb-v237-ops.js", "/js/qtb-template-smart-engine-v1033.js", "/js/qtb-quality-gate.js", "/js/qtb-job-watch.js", "/js/qtb-video-state.js", "/js/qtb-v500-production.js", "/js/qtb-premium-2026.js", "/js/qtb-creator-smart-scenes-v1036.js", "/js/qtb-unified-v1001.js", "/js/qtb-v236-personal.js?v=1.0.19", "/js/qtb-creator-complete.js", "/js/dashboard.js", "/js/qtb-security-client.js", "/js/qtb-v233-app.js", "/js/qtb-qubi-guide.js", "/js/qtb-creator-oneclick-v1040.js", "/js/qtb-scene-director.js", "/js/qtb-job-notices.js", "/js/qtb-analytics-v1000.js", "/js/qtb-public-release-v8.js", "/js/qtb-v238-recovery.js", "/js/qtb-qubi-placement.js", "/js/qtb-support.js", "/js/qtb-qubi.js", "/js/qtb-publish-center.js", "/js/qtb-v234-product.js?v=1.0.19", "/js/qtb-collaboration-v8.js", "/js/qtb-mobile-focus.js?v=1.0.19", "/js/admin-growth.js", "/js/qtb-workspace.js", "/js/qtb-desktop-bridge.js", "/js/admin.js", "/js/qtb-creator-integrated.js", "/js/qtb-qubi-workflow.js", "/js/qtb-creator-copilot.js", "/js/qtb-visual-consistency-v1036.js", "/js/qtb-onboarding.js", "/js/qtb-dashboard.js?v=1.0.19", "/js/qtb-ai-router-v860.js", "/js/qtb-pwa.js", "/js/qtb-enterprise.js", "/js/qtb-background-editor.js", "/js/qtb-onboarding-launcher.js", "/js/qtb-creator-ai-v1000.js", "/js/qtb-ui.js", "/js/ai-generate.js", "/js/qtb-premium.js", "/js/qtb-resumable-upload-v1043.js", "/js/qtb-telemetry-v8.js", "/js/coin-topup.js", "/js/referral.js", "/js/qtb-creator-editor-v1000.js", "/js/qtb-content-automation-v850.js", "/js/qtb-marketplace-v8.js", "/js/qtb-creator-suite.js", "/js/qtb-mobile-2026.js", "/js/qtb-smart-scene-engine-v1034.js", "/js/qtb-v242-account.js", "/js/qtb-qubi-continuity.js"];
  var BUILD = '1.0.4-support1';
  var pages = ["/settings.html", "/workspace.html", "/index.html", "/release-manager.html", "/collaboration.html", "/enhance.html", "/404.html", "/coin-topup.html", "/publish.html", "/public-release.html", "/history.html", "/terms.html", "/vietsub.html", "/background.html", "/reset-password.html", "/download.html", "/content-automation.html", "/video60.html", "/privacy.html", "/account.html", "/music.html", "/maintenance.html", "/admin.html", "/enterprise.html", "/onboarding.html", "/marketplace.html", "/tts.html", "/analytics.html", "/"];
  function page() { return pages.indexOf(w.location.pathname) >= 0 ? w.location.pathname : '[trang-khac]'; }
  function endpoint(value) {
    try {
      var u = new URL(typeof value === 'string' ? value : value.url, w.location.href);
      if (u.origin !== w.location.origin || !u.pathname.startsWith('/api/')) return null;
      // Keep only the API family; IDs, query strings and fragments are discarded.
      var group = u.pathname.split('/')[2];
      return ['auth','video60','vietsub','jobs','admin','user','account','billing','projects','v8'].indexOf(group) >= 0 ? '/api/' + group + '/…' : '/api/…';
    } catch (_) { return null; }
  }
  function advice(code) {
    if (code === 'NETWORK') return 'Kiểm tra kết nối mạng. Nếu vừa bấm tạo video, xem Lịch sử trước khi thử lại để tránh tạo trùng.';
    if (code === 'HTTP_401') return 'Phiên đăng nhập có thể đã hết hạn. Giữ lại nội dung đang nhập trước khi đăng nhập lại.';
    if (code === 'HTTP_403') return 'Bạn chưa có quyền hoặc phiên xác thực đã thay đổi. Sao chép báo lỗi để kiểm tra.';
    if (code === 'HTTP_429') return 'Có quá nhiều yêu cầu. Chờ một lúc rồi thử lại.';
    if (code === 'HTTP_413') return 'Tệp gửi lên quá lớn. Kiểm tra giới hạn dung lượng trên trang.';
    return 'Giữ lại nội dung đang làm. Sao chép báo lỗi và ghi thêm thao tác vừa thực hiện để người sửa kiểm tra.';
  }
  function report() { return JSON.stringify({build:BUILD,page:page(),online:w.navigator.onLine !== false,errors:rows.slice()}, null, 2); }
  function render() {
    if (!panel && w.document.body) {
      panel = w.document.createElement('details'); panel.id = 'qtb-support';
      panel.innerHTML = '<summary>Báo lỗi / Trợ giúp</summary><div class="qtb-support-body"><p role="status" aria-live="polite"></p><p>Thông tin kỹ thuật chỉ nằm trong trang này. Bạn có thể xem trước rồi sao chép để gửi sửa.</p><label for="qtb-support-report">Thông tin báo lỗi</label><textarea id="qtb-support-report" readonly rows="7"></textarea><div><button type="button" data-copy>Sao chép báo lỗi</button><button type="button" data-clear>Xóa báo lỗi</button></div></div>';
      w.document.body.appendChild(panel);
      output = panel.querySelector('textarea'); statusText = panel.querySelector('[role="status"]');
      panel.querySelector('[data-copy]').onclick = async function () {
        try { await w.navigator.clipboard.writeText(report()); statusText.textContent = 'Đã sao chép. Bạn có thể dán để gửi sửa.'; }
        catch (_) { output.focus(); output.select(); statusText.textContent = 'Chạm giữ vùng thông tin đã chọn, rồi chọn Sao chép.'; }
      };
      panel.querySelector('[data-clear]').onclick = function () { rows.length = 0; render(); };
    }
    if (!panel) return;
    output.value = report();
    statusText.textContent = rows.length ? advice(rows[rows.length - 1].code) : 'Chưa ghi nhận lỗi trong lần mở trang này.';
    panel.querySelector('summary').textContent = rows.length ? 'Báo lỗi / Trợ giúp (' + rows.length + ')' : 'Báo lỗi / Trợ giúp';
  }
  function capture(code, info) {
    try {
      info = info || {};
      var row = {time:new Date().toISOString(),code:code,page:page(),step:step};
      if (info.file) { try { var u = new URL(info.file, w.location.href); if (u.origin === w.location.origin && scripts.indexOf(u.pathname) >= 0) row.file = u.pathname; } catch (_) {} }
      if (info.endpoint) row.endpoint = info.endpoint;
      if (/^[A-Za-z0-9._:-]{8,100}$/.test(info.requestId || '')) row.requestId = info.requestId;
      if (Number.isInteger(info.line) && info.line > 0) row.line = info.line;
      if (Number.isInteger(info.column) && info.column > 0) row.column = info.column;
      rows.push(row); if (rows.length > 20) rows.shift(); render();
    } catch (_) { /* The existing app remains authoritative. */ }
  }
  if (typeof w.fetch === 'function') {
    var original = w.fetch;
    w.fetch = async function () {
      var args = arguments, route = endpoint(args[0]), response;
      try { response = await original.apply(this, args); }
      catch (err) { if (route && (!err || err.name !== 'AbortError')) capture('NETWORK', {endpoint:route}); throw err; }
      if (route && response.status >= 400) {
        var id = ''; try { id = response.headers.get('X-Request-ID'); } catch (_) {}
        capture('HTTP_' + response.status, {endpoint:route,requestId:id});
      }
      return response;
    };
  }
  w.addEventListener('error', function (e) { capture(e.target && e.target !== w ? 'RESOURCE' : 'JAVASCRIPT', {line:e.lineno,column:e.colno,file:e.filename}); }, true);
  w.addEventListener('unhandledrejection', function (e) { if (!e.reason || e.reason.name !== 'AbortError') capture('PROMISE'); });
  function workflow(e) {
    var d = e.detail || {}, value = d.status || d.type;
    if (['source','settings','plan','uploading','queued','running','processing','done','completed','failed','error','cancelled'].indexOf(value) >= 0) step = value;
    if (value === 'failed' || value === 'error') capture('JOB_FAILED');
  }
  w.addEventListener('qtb:workflow', workflow);
  w.addEventListener('qtb:job-state', workflow);
  w.addEventListener('qtb:creator-render-update', function(e){ workflow({detail:(e.detail || {}).job}); });
  w.QTBSupport = {report:report,clear:function(){rows.length=0;render();}};
  if (w.document.readyState === 'loading') w.document.addEventListener('DOMContentLoaded', render, {once:true}); else render();
})(window);
