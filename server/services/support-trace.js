"use strict";
// Only operational metadata: never request bodies, headers, URLs or user data.
function createTrace(write) {
  return function supportTrace(req, res, next) {
    const started = Date.now();
    res.on('finish', () => {
      if (res.statusCode < 400) return;
      try { write('warn', 'support_http_failure', {
        requestId: req.requestId,
        status: res.statusCode,
        method: /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(req.method) ? req.method : 'OTHER',
        route: typeof req.route?.path === 'string' ? req.route.path : '[unmatched]',
        durationMs: Math.max(0, Date.now() - started)
      }); } catch (_) { /* Diagnostics must never interrupt requests. */ }
    });
    next();
  };
}
module.exports = { createTrace };
