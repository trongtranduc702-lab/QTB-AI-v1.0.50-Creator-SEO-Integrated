const { normalizeSubscription } = require('./subscription');

const PLAN_POLICIES = Object.freeze({
  free: Object.freeze({
    id: 'free', name: 'Miễn phí', rank: 0,
    quotas: Object.freeze({ aiVideoPerMonth: 3, ttsCharsPerMonth: 20000 }),
    features: Object.freeze(['core_tools','coin_topup'])
  }),
  basic: Object.freeze({
    id: 'basic', name: 'Cơ bản', rank: 1,
    quotas: Object.freeze({ aiVideoPerMonth: 20, ttsCharsPerMonth: 150000 }),
    features: Object.freeze(['core_tools','coin_topup','ai_video','download_hd'])
  }),
  creator: Object.freeze({
    id: 'creator', name: 'Creator', rank: 2,
    quotas: Object.freeze({ aiVideoPerMonth: 80, ttsCharsPerMonth: 600000 }),
    features: Object.freeze(['core_tools','coin_topup','ai_video','download_hd','premium_models','creator_presets'])
  }),
  pro: Object.freeze({
    id: 'pro', name: 'Pro', rank: 3,
    quotas: Object.freeze({ aiVideoPerMonth: 250, ttsCharsPerMonth: 2000000 }),
    features: Object.freeze(['core_tools','coin_topup','ai_video','download_hd','premium_models','creator_presets','priority_queue','pro_exports'])
  })
});

function boolEnv(name, fallback=false){
  const raw = process.env[name];
  if (raw == null || String(raw).trim() === '') return fallback;
  return /^(1|true|yes|on)$/i.test(String(raw).trim());
}
function currentPlan(user){
  const sub = normalizeSubscription(user);
  const id = (sub.status === 'active' || sub.status === 'grace') && PLAN_POLICIES[sub.planId] ? sub.planId : 'free';
  return PLAN_POLICIES[id] || PLAN_POLICIES.free;
}
function monthStart(){ const d=new Date(); return new Date(d.getFullYear(),d.getMonth(),1).getTime(); }
function t(v){ const x=new Date(v||0).getTime(); return Number.isFinite(x)?x:0; }
function usageForUser(db,userId){
  const start=monthStart();
  const jobs=(db.jobs||[]).filter(j=>j&&j.userId===userId&&j.modelType==='video'&&j.engine==='real'&&j.status!=='failed'&&!j.refunded&&t(j.createdAt)>=start);
  const tts=(db.usage||[]).filter(r=>r&&r.userId===userId&&r.type==='tts'&&!r.refunded&&t(r.createdAt)>=start);
  return { aiVideoMonth: jobs.length, ttsCharsMonth: tts.reduce((s,r)=>s+(Number(r.chars)||0),0) };
}
function quotaSnapshot(db,userId,user){
  const plan=currentPlan(user), usage=usageForUser(db,userId), q=plan.quotas;
  return {
    planId:plan.id, planName:plan.name,
    enforced: boolEnv('PLAN_QUOTAS_ENFORCED', false),
    limits:{...q}, usage,
    remaining:{
      aiVideoPerMonth: Math.max(0,q.aiVideoPerMonth-usage.aiVideoMonth),
      ttsCharsPerMonth: Math.max(0,q.ttsCharsPerMonth-usage.ttsCharsMonth)
    }
  };
}
function hasFeature(user,feature){ return currentPlan(user).features.includes(feature); }
function checkFeature(user,feature,minPlan){
  const plan=currentPlan(user), needed=PLAN_POLICIES[minPlan||'free']||PLAN_POLICIES.free;
  if (plan.rank>=needed.rank && hasFeature(user,feature)) return {ok:true,plan};
  return {ok:false,plan,error:`Tính năng này cần gói ${needed.name} trở lên.`};
}
function checkVideoQuota(db,userId,user){
  const snap=quotaSnapshot(db,userId,user);
  if (!snap.enforced) return {ok:true,snapshot:snap};
  if (snap.remaining.aiVideoPerMonth<=0) return {ok:false,snapshot:snap,error:`Đã dùng hết quota AI video tháng này của gói ${snap.planName}.`};
  return {ok:true,snapshot:snap};
}
function checkTtsQuota(db,userId,user,chars){
  const snap=quotaSnapshot(db,userId,user);
  if (!snap.enforced) return {ok:true,snapshot:snap};
  if (snap.usage.ttsCharsMonth+(Number(chars)||0)>snap.limits.ttsCharsPerMonth) return {ok:false,snapshot:snap,error:`Đã dùng hết quota TTS tháng này của gói ${snap.planName}.`};
  return {ok:true,snapshot:snap};
}
function premiumModelSet(){ return new Set(String(process.env.PREMIUM_AI_MODELS||'').split(',').map(s=>s.trim()).filter(Boolean)); }
function checkModelAccess(user,model){
  if (!model || !premiumModelSet().has(String(model))) return {ok:true};
  return checkFeature(user,'premium_models','creator');
}
function publicPolicies(){ return Object.values(PLAN_POLICIES).map(p=>({id:p.id,name:p.name,rank:p.rank,quotas:{...p.quotas},features:[...p.features]})); }

module.exports={ PLAN_POLICIES,currentPlan,quotaSnapshot,checkFeature,checkVideoQuota,checkTtsQuota,checkModelAccess,publicPolicies };
