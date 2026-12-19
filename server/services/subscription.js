function nowMs() { return Date.now(); }
function graceDays(){
  const n=Number(process.env.SUBSCRIPTION_GRACE_DAYS);
  return Number.isFinite(n) && n >= 0 ? Math.min(30, Math.floor(n)) : 3;
}

function baseSubscription() {
  return { planId: 'free', planName: 'Miễn phí', status: 'inactive', startsAt: null, endsAt: null, graceEndsAt: null, lastRequestId: null };
}

function normalizeSubscription(user) {
  if (!user || typeof user !== 'object') return baseSubscription();
  const sub = user.subscription && typeof user.subscription === 'object' ? user.subscription : baseSubscription();
  const ends = sub.endsAt ? new Date(sub.endsAt).getTime() : 0;
  const paidPlan = !!sub.planId && sub.planId !== 'free';
  const active = paidPlan && !!ends && ends > nowMs();
  const graceEndMs = paidPlan && ends ? ends + graceDays()*24*60*60*1000 : 0;
  const inGrace = !active && paidPlan && graceEndMs > nowMs();
  const normalized = {
    ...baseSubscription(),
    ...sub,
    status: active ? 'active' : inGrace ? 'grace' : 'inactive',
    graceEndsAt: paidPlan && ends ? new Date(graceEndMs).toISOString() : null,
    graceDays: graceDays()
  };
  if (!active && !inGrace && paidPlan) normalized.expired = true;
  if (inGrace) normalized.paymentDue = true;
  return normalized;
}

function activateSubscription(user, pkg, requestId) {
  const current = normalizeSubscription(user);
  const now = new Date();
  const currentEndMs = current.status === 'active' && current.endsAt ? new Date(current.endsAt).getTime() : 0;
  const replaceCurrentPeriod = !!pkg.replaceCurrentPeriod;
  const startMs = replaceCurrentPeriod ? now.getTime() : Math.max(now.getTime(), currentEndMs || 0);
  const durationMs = Math.max(1, Number(pkg.durationDays || 30)) * 24 * 60 * 60 * 1000;
  const end = new Date(startMs + durationMs);

  user.subscription = {
    planId: pkg.planId || pkg.id || 'monthly',
    planName: pkg.planName || 'Gói tháng',
    status: 'active',
    startsAt: replaceCurrentPeriod ? now.toISOString() : (current.status === 'active' && current.startsAt ? current.startsAt : now.toISOString()),
    renewedAt: now.toISOString(),
    endsAt: end.toISOString(),
    graceEndsAt: new Date(end.getTime()+graceDays()*24*60*60*1000).toISOString(),
    lastRequestId: requestId || null,
    durationDays: Number(pkg.durationDays || 30),
    autoRenew: false
  };
  return normalizeSubscription(user);
}

module.exports = { baseSubscription, normalizeSubscription, activateSubscription, graceDays };
