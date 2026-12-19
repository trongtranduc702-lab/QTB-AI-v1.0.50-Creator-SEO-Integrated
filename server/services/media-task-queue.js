'use strict';

const mediaJobs = require('./media-jobs');
const governor = require('./job-resource-governor');
const smartCache = require('./smart-media-cache');

const queue = [];
const running = new Map();
const dedupeLeaders = new Map();
const dedupeFollowers = new Map();
let ownerCursor = 0;

function concurrency() {
  const fixed = governor.configuredOrAuto('QTB_MEDIA_WORKER_CONCURRENCY');
  if (fixed != null) return Math.max(1, Math.min(8, fixed));
  return governor.recommendedConcurrency('media', { minimum:1, maximum:8, fallback:2 });
}
function effectiveConcurrency() { return governor.adaptiveLimit(concurrency()).effective; }
function maxQueue() {
  const n = Number(process.env.QTB_MEDIA_QUEUE_MAX || 120);
  return Math.max(10, Math.min(1000, Number.isFinite(n) ? Math.floor(n) : 120));
}
function perUserConcurrency() { return governor.perUserLimit('media', 1); }
function normPriority(value) {
  const v = String(value || 'normal').toLowerCase();
  return ['high','normal','low'].includes(v) ? v : 'normal';
}
function weight(value) { return ({ high: 2, normal: 1, low: 0 })[normPriority(value)]; }
function ownerKey(value) { return String(value || '__anonymous__'); }
function activeByOwner(ownerId) {
  const key = ownerKey(ownerId);
  let count = 0;
  for (const item of running.values()) if (ownerKey(item.ownerId) === key) count += 1;
  return count;
}
function updatePositions() {
  queue.forEach((item, index) => {
    try { mediaJobs.update(item.id, { queuePosition:index + 1, priority:item.priority, queuedAt:item.queuedAt }); } catch (_) {}
  });
}
function candidateIndex() {
  if (!queue.length) return -1;
  const ownerLimit = perUserConcurrency();
  const eligible = [];
  for (let i = 0; i < queue.length; i += 1) {
    const item = queue[i];
    if (!item) continue;
    if (item.notBefore && Date.now() < item.notBefore) continue;
    if (activeByOwner(item.ownerId) >= ownerLimit) continue;
    eligible.push({ i, item });
  }
  if (!eligible.length) return -1;
  const bestWeight = Math.max(...eligible.map(x => weight(x.item.priority)));
  const best = eligible.filter(x => weight(x.item.priority) === bestWeight);
  const owners = [...new Set(best.map(x => ownerKey(x.item.ownerId)))];
  if (!owners.length) return best[0].i;
  ownerCursor %= owners.length;
  const chosenOwner = owners[ownerCursor];
  ownerCursor = (ownerCursor + 1) % Math.max(1, owners.length);
  return (best.find(x => ownerKey(x.item.ownerId) === chosenOwner) || best[0]).i;
}
function withTimeout(item) {
  const timeout = Math.max(1000, Number(item.timeoutMs) || governor.timeoutMs('media', 45));
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(async () => {
      try { if (typeof item.onTimeout === 'function') await item.onTimeout(); } catch (_) {}
      const error = new Error(`Tác vụ media vượt quá thời gian cho phép (${Math.round(timeout/60000)} phút).`);
      error.code = 'JOB_TIMEOUT';
      reject(error);
    }, timeout);
    timer.unref?.();
  });
  return Promise.race([Promise.resolve().then(() => item.run()), timeoutPromise]).finally(() => { if (timer) clearTimeout(timer); });
}
function pump() {
  if (require('./reference-analysis').isRunning() || require('./threads-projects').isRunning()) return;
  const limit = effectiveConcurrency();
  while (running.size < limit && queue.length) {
    const idx = candidateIndex();
    if (idx < 0) break;
    const [item] = queue.splice(idx, 1);
    if (!item || typeof item.run !== 'function') continue;
    updatePositions();
    running.set(item.id, item);
    try {
      mediaJobs.update(item.id, {
        queuePosition:null,
        status:'running',
        priority:item.priority,
        resourcePressure:governor.snapshot().pressure,
        startedAt:new Date().toISOString(),
        timeoutAt:new Date(Date.now() + (Number(item.timeoutMs) || governor.timeoutMs('media',45))).toISOString()
      });
    } catch (_) {}
    withTimeout(item)
      .catch((error) => {
        try {
          const current = item.ownerId ? mediaJobs.getForOwner(item.id, item.ownerId) : null;
          if (!current || !['done','cancelled'].includes(String(current.status))) {
            mediaJobs.update(item.id, { status:'failed', error:error?.message || 'Tác vụ media thất bại.', queuePosition:null });
          }
        } catch (_) {}
      })
      .finally(() => {
        running.delete(item.id);
        if (item.dedupeKey) {
          const leader = item.ownerId ? mediaJobs.getForOwner(item.id, item.ownerId) : null;
          if (leader?.status === 'done' && leader.outputUrl) smartCache.set(item.dedupeKey, { outputUrl:leader.outputUrl, kind:item.kind, leaderId:item.id });
          const followers = dedupeFollowers.get(item.id) || [];
          for (const follower of followers) {
            const patch = leader?.status === 'done' && leader.outputUrl
              ? { status:'done', progress:100, outputUrl:leader.outputUrl, error:null, queuePosition:null }
              : { status:leader?.status === 'cancelled' ? 'cancelled' : 'failed', progress:Number(leader?.progress||0), error:leader?.error || 'Tác vụ nguồn trùng lặp không hoàn tất.', queuePosition:null };
            try { mediaJobs.update(follower.id, patch); } catch (_) {}
            if (typeof follower.onDedupeComplete === 'function') { try { follower.onDedupeComplete({ ...patch, duplicateOf:item.id, cacheHit:false }); } catch (_) {} }
          }
          dedupeFollowers.delete(item.id);
          if (dedupeLeaders.get(item.dedupeKey) === item.id) dedupeLeaders.delete(item.dedupeKey);
        }
        setImmediate(pump);
      });
  }
}
function enqueue({ id, ownerId, kind, priority='normal', run, onTimeout, timeoutMs, notBefore=0, dedupeKey='', onDedupeComplete }) {
  const key = String(id || '').trim();
  if (!key || typeof run !== 'function') return { ok:false, error:'Thiếu tác vụ media.' };
  if (running.has(key) || queue.some(x => x.id === key)) return { ok:true, duplicate:true, position:position(key) };
  const dk = String(dedupeKey || '').trim();
  if (dk) {
    const cached = smartCache.get(dk);
    if (cached?.outputUrl) {
      try { mediaJobs.update(key, { status:'done', progress:100, outputUrl:cached.outputUrl, error:null, queuePosition:null }); } catch (_) {}
      if (typeof onDedupeComplete === 'function') setImmediate(() => { try { onDedupeComplete({ status:'done', progress:100, outputUrl:cached.outputUrl, cacheHit:true, duplicateOf:cached.leaderId || null }); } catch (_) {} });
      return { ok:true, cached:true, deduped:true, outputUrl:cached.outputUrl, position:null };
    }
    const leaderId = dedupeLeaders.get(dk);
    if (leaderId) {
      const followers = dedupeFollowers.get(leaderId) || [];
      followers.push({ id:key, ownerId:String(ownerId || ''), onDedupeComplete });
      dedupeFollowers.set(leaderId, followers);
      try { mediaJobs.update(key, { status:'queued', progress:0, queuePosition:null, settings:{ ...(mediaJobs.getForOwner(key, ownerId)?.settings || {}), duplicateOf:leaderId } }); } catch (_) {}
      return { ok:true, duplicate:true, deduped:true, duplicateOf:leaderId, position:null };
    }
  }
  if (queue.length >= maxQueue()) return { ok:false, error:'Hàng đợi media đang đầy. Vui lòng thử lại sau.' };
  const item = {
    id:key,
    ownerId:String(ownerId || ''),
    kind:String(kind || 'media'),
    priority:normPriority(priority),
    queuedAt:new Date().toISOString(),
    run,
    onTimeout,
    timeoutMs:Number(timeoutMs) || governor.timeoutMs('media', 45),
    notBefore:Number(notBefore) || 0,
    dedupeKey:dk,
    onDedupeComplete
  };
  if (dk) dedupeLeaders.set(dk, key);
  let insertAt = queue.length;
  for (let i = 0; i < queue.length; i += 1) {
    if (weight(queue[i].priority) < weight(item.priority)) { insertAt = i; break; }
  }
  queue.splice(insertAt, 0, item);
  updatePositions();
  setImmediate(pump);
  return { ok:true, queued:true, position:position(key), concurrency:concurrency(), effectiveConcurrency:effectiveConcurrency(), perUserConcurrency:perUserConcurrency() };
}
function cancelQueued(id) {
  const key = String(id || '').trim();
  const idx = queue.findIndex(x => x.id === key);
  if (idx < 0) return false;
  const [item] = queue.splice(idx, 1);
  updatePositions();
  if (item?.dedupeKey && dedupeLeaders.get(item.dedupeKey) === key) {
    dedupeLeaders.delete(item.dedupeKey);
    const followers = dedupeFollowers.get(key) || [];
    for (const follower of followers) {
      try { mediaJobs.update(follower.id, { status:'cancelled', error:null, queuePosition:null }); } catch (_) {}
      if (typeof follower.onDedupeComplete === 'function') { try { follower.onDedupeComplete({ status:'cancelled', progress:0, outputUrl:null, error:null, duplicateOf:key, cacheHit:false }); } catch (_) {} }
    }
    dedupeFollowers.delete(key);
  }
  try { mediaJobs.update(key, { queuePosition:null }); } catch (_) {}
  return true;
}
function position(id) {
  const idx = queue.findIndex(x => x.id === String(id || ''));
  return idx < 0 ? null : idx + 1;
}
function isRunning(id) { return running.has(String(id || '')); }
function summary() {
  const resource = governor.adaptiveLimit(concurrency());
  return {
    active: running.size,
    queued: queue.length,
    concurrency: concurrency(),
    effectiveConcurrency: resource.effective,
    perUserConcurrency: perUserConcurrency(),
    maxQueue: maxQueue(),
    resource,
    dedupe: { leaders:dedupeLeaders.size, followers:[...dedupeFollowers.values()].reduce((n,x)=>n+x.length,0), cache:smartCache.stats() },
    items: queue.map((x, i) => ({ id:x.id, ownerId:x.ownerId, kind:x.kind, priority:x.priority, position:i + 1, queuedAt:x.queuedAt, notBefore:x.notBefore || null }))
  };
}

const monitor = setInterval(() => pump(), Math.max(1000, Number(process.env.QTB_RESOURCE_POLL_MS || 5000)));
monitor.unref?.();

module.exports = { enqueue, cancelQueued, position, isRunning, summary, concurrency, effectiveConcurrency, perUserConcurrency, maxQueue, pump };
