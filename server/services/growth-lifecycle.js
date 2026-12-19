const crypto = require('crypto');
const { PLAN_POLICIES } = require('./plan-policy');
const { normalizeSubscription } = require('./subscription');

function nowIso(){ return new Date().toISOString(); }
function cleanCode(v){ return String(v||'').trim().toUpperCase().replace(/[^A-Z0-9_-]/g,'').slice(0,32); }
function id(prefix){ return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`; }
function num(v, fallback=0){ const n=Number(v); return Number.isFinite(n)?n:fallback; }
function bool(v){ return v===true || /^(1|true|yes|on)$/i.test(String(v||'')); }
function planRank(planId){ return (PLAN_POLICIES[planId]||PLAN_POLICIES.free).rank; }

function ensureGrowth(db){
  db.coupons = Array.isArray(db.coupons) ? db.coupons : [];
  db.couponRedemptions = Array.isArray(db.couponRedemptions) ? db.couponRedemptions : [];
  db.growthEvents = Array.isArray(db.growthEvents) ? db.growthEvents : [];
  db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
  db.notificationOutbox = Array.isArray(db.notificationOutbox) ? db.notificationOutbox : [];
  return db;
}

function publicCoupon(c){
  return { id:c.id, code:c.code, label:c.label||c.code, kind:c.kind, value:c.value, planId:c.planId||null,
    maxUses:c.maxUses||null, uses:c.uses||0, startsAt:c.startsAt||null, endsAt:c.endsAt||null,
    active:c.active!==false, firstPurchaseOnly:!!c.firstPurchaseOnly, createdAt:c.createdAt };
}

function couponValid(db, userId, coupon, pkg){
  if (!coupon || coupon.active===false) return {ok:false,error:'Mã ưu đãi không hoạt động.'};
  const now=Date.now();
  if (coupon.startsAt && new Date(coupon.startsAt).getTime()>now) return {ok:false,error:'Mã ưu đãi chưa bắt đầu.'};
  if (coupon.endsAt && new Date(coupon.endsAt).getTime()<now) return {ok:false,error:'Mã ưu đãi đã hết hạn.'};
  if (coupon.maxUses && num(coupon.uses)>=num(coupon.maxUses)) return {ok:false,error:'Mã ưu đãi đã hết lượt.'};
  if (coupon.planId && pkg && pkg.planId !== coupon.planId) return {ok:false,error:'Mã này không áp dụng cho gói đã chọn.'};
  if (coupon.packageId && pkg && pkg.id !== coupon.packageId) return {ok:false,error:'Mã này không áp dụng cho sản phẩm đã chọn.'};
  if (coupon.firstPurchaseOnly && (db.requests||[]).some(r=>r.userId===userId && r.status==='approved')) return {ok:false,error:'Mã chỉ dành cho lần thanh toán đầu tiên.'};
  if ((db.couponRedemptions||[]).some(r=>r.userId===userId && r.couponId===coupon.id && coupon.oncePerUser!==false)) return {ok:false,error:'Bạn đã sử dụng mã này.'};
  return {ok:true};
}

function findCoupon(db, code){
  const c=cleanCode(code); if(!c) return null;
  return (db.coupons||[]).find(x=>cleanCode(x.code)===c) || null;
}

function quoteCoupon(db,userId,code,pkg){
  ensureGrowth(db);
  const coupon=findCoupon(db,code);
  if(!coupon) return {ok:false,error:'Mã ưu đãi không tồn tại.'};
  const valid=couponValid(db,userId,coupon,pkg); if(!valid.ok) return valid;
  const base=Math.max(0,num(pkg&&pkg.amount));
  let discount=0, bonusCoins=0, bonusDays=0;
  if(coupon.kind==='percent') discount=Math.min(base,Math.round(base*Math.min(100,Math.max(0,num(coupon.value)))/100));
  if(coupon.kind==='fixed') discount=Math.min(base,Math.max(0,num(coupon.value)));
  if(coupon.kind==='bonus_coin') bonusCoins=Math.max(0,Math.floor(num(coupon.value)));
  if(coupon.kind==='bonus_days') bonusDays=Math.max(0,Math.floor(num(coupon.value)));
  return {ok:true,coupon:publicCoupon(coupon),baseAmount:base,discount,finalAmount:Math.max(0,base-discount),bonusCoins,bonusDays};
}

function redeemCoupon(db,userId,couponId,requestId){
  ensureGrowth(db);
  const coupon=db.coupons.find(c=>c.id===couponId); if(!coupon) return;
  coupon.uses=num(coupon.uses)+1;
  db.couponRedemptions.push({id:id('cr'),couponId,userId,requestId,redeemedAt:nowIso()});
}

function createCoupon(db,input,actor){
  ensureGrowth(db);
  const code=cleanCode(input.code); if(!code) throw new Error('Coupon code không hợp lệ.');
  if(findCoupon(db,code)) throw new Error('Coupon code đã tồn tại.');
  const allowed=new Set(['percent','fixed','bonus_coin','bonus_days']);
  const kind=allowed.has(input.kind)?input.kind:'percent';
  const c={id:id('cpn'),code,label:String(input.label||code).slice(0,80),kind,value:num(input.value),planId:input.planId&&PLAN_POLICIES[input.planId]?input.planId:null,
    packageId:input.packageId||null,maxUses:Math.max(0,Math.floor(num(input.maxUses)))||null,uses:0,startsAt:input.startsAt||null,endsAt:input.endsAt||null,
    active:input.active!==false,firstPurchaseOnly:bool(input.firstPurchaseOnly),oncePerUser:input.oncePerUser!==false,createdAt:nowIso(),createdBy:actor||'admin'};
  db.coupons.push(c); db.growthEvents.push({id:id('ge'),type:'coupon_created',actor:actor||'admin',couponId:c.id,at:nowIso()});
  return c;
}

function startTrial(db,userId,user,planId='creator'){
  ensureGrowth(db);
  const days=Math.max(1,Math.min(30,Math.floor(num(process.env.TRIAL_DAYS,7))));
  const plan=PLAN_POLICIES[planId]||PLAN_POLICIES.creator;
  if(user.trialUsedAt) return {ok:false,error:'Tài khoản đã dùng thử trước đây.'};
  const sub=normalizeSubscription(user);
  if(sub.status==='active' || sub.status==='grace') return {ok:false,error:'Tài khoản đang có gói trả phí.'};
  const now=new Date(), end=new Date(now.getTime()+days*86400000);
  user.subscription={planId:plan.id,planName:plan.name,status:'active',startsAt:now.toISOString(),endsAt:end.toISOString(),graceEndsAt:end.toISOString(),trial:true,trialDays:days,autoRenew:false,lastRequestId:null};
  user.trialUsedAt=now.toISOString();
  db.growthEvents.push({id:id('ge'),type:'trial_started',userId,planId:plan.id,days,at:nowIso()});
  return {ok:true,subscription:normalizeSubscription(user)};
}

function requestPlanChange(db,userId,user,targetPlanId){
  ensureGrowth(db);
  const target=PLAN_POLICIES[targetPlanId]; if(!target || target.id==='free') return {ok:false,error:'Gói đích không hợp lệ.'};
  const sub=normalizeSubscription(user), current=PLAN_POLICIES[sub.planId]||PLAN_POLICIES.free;
  if(current.id===target.id) return {ok:false,error:'Bạn đang ở gói này.'};
  const direction=target.rank>current.rank?'upgrade':'downgrade';
  user.pendingPlanChange={targetPlanId:target.id,targetPlanName:target.name,direction,requestedAt:nowIso(),effectiveAt:direction==='upgrade'?'after_payment':(sub.endsAt||'after_current_period')};
  db.growthEvents.push({id:id('ge'),type:'plan_change_requested',userId,fromPlanId:current.id,toPlanId:target.id,direction,at:nowIso()});
  return {ok:true,pendingPlanChange:user.pendingPlanChange};
}

function lifecycleSnapshot(db,userId,user){
  ensureGrowth(db);
  const sub=normalizeSubscription(user), now=Date.now(), end=sub.endsAt?new Date(sub.endsAt).getTime():0;
  const daysLeft=end?Math.ceil((end-now)/86400000):null;
  const reminders=[];
  if((sub.status==='active'||sub.status==='grace') && daysLeft!=null && daysLeft<=7) reminders.push({type:'expiry',severity:daysLeft<=1?'high':'medium',daysLeft:Math.max(0,daysLeft),message:daysLeft<=0?'Gói đang trong thời gian gia hạn.':`Gói còn ${daysLeft} ngày.`});
  return {subscription:sub,trialEligible:!user.trialUsedAt && sub.status==='inactive',trialPlan:process.env.TRIAL_PLAN_ID||'creator',trialDays:Math.max(1,Math.min(30,Math.floor(num(process.env.TRIAL_DAYS,7)))),pendingPlanChange:user.pendingPlanChange||null,reminders};
}

function campaignStats(db){
  ensureGrowth(db);
  return (db.coupons||[]).map(c=>{
    const red=(db.couponRedemptions||[]).filter(r=>r.couponId===c.id);
    const reqIds=new Set(red.map(r=>r.requestId));
    const revenue=(db.requests||[]).filter(r=>reqIds.has(r.id)&&r.status==='approved').reduce((s,r)=>s+num(r.amount),0);
    return {...publicCoupon(c),redemptions:red.length,approvedRevenue:revenue};
  }).sort((a,b)=>b.redemptions-a.redemptions);
}

function subscriptionProration(user,pkg){
  if(!pkg || pkg.kind!=='subscription') return {ok:true,credit:0,finalAmount:num(pkg&&pkg.amount),replaceCurrentPeriod:false};
  const sub=normalizeSubscription(user);
  if(sub.status!=='active' || !sub.endsAt || sub.trial) return {ok:true,credit:0,finalAmount:num(pkg.amount),replaceCurrentPeriod:false};
  const current=PLAN_POLICIES[sub.planId]||PLAN_POLICIES.free, target=PLAN_POLICIES[pkg.planId]||PLAN_POLICIES.free;
  if(target.rank<current.rank) return {ok:false,error:`Hạ từ ${current.name} xuống ${target.name} chỉ được ghi nhận cho kỳ sau; không thanh toán gói thấp hơn khi kỳ hiện tại còn hiệu lực.`};
  if(target.rank<=current.rank) return {ok:true,credit:0,finalAmount:num(pkg.amount),replaceCurrentPeriod:false};
  const {SUBSCRIPTION_PACKAGES}=require('./topup-packages');
  const currentPkg=SUBSCRIPTION_PACKAGES.find(x=>x.planId===current.id);
  if(!currentPkg) return {ok:true,credit:0,finalAmount:num(pkg.amount),replaceCurrentPeriod:true};
  const totalDays=Math.max(1,num(user.subscription&&user.subscription.durationDays,30));
  const remaining=Math.max(0,new Date(sub.endsAt).getTime()-Date.now());
  const fraction=Math.min(1,remaining/(totalDays*86400000));
  const credit=Math.min(num(pkg.amount),Math.max(0,Math.round(num(currentPkg.amount)*fraction)));
  return {ok:true,credit,finalAmount:Math.max(0,num(pkg.amount)-credit),replaceCurrentPeriod:true,remainingFraction:Number(fraction.toFixed(4)),fromPlanId:current.id,toPlanId:target.id};
}

function expiryNotifications(db){
  ensureGrowth(db);
  const days=[7,3,1]; const now=Date.now(); let created=0;
  for(const [userId,user] of Object.entries(db.users||{})){
    const sub=normalizeSubscription(user); if(sub.status!=='active'||!sub.endsAt) continue;
    const left=Math.ceil((new Date(sub.endsAt).getTime()-now)/86400000); if(!days.includes(left)) continue;
    const key=`expiry:${userId}:${sub.endsAt}:${left}`;
    if(db.notifications.some(n=>n.key===key)) continue;
    const row={id:id('ntf'),key,userId,type:'subscription_expiry',title:'Gói sắp hết hạn',message:`Gói ${sub.planName} còn ${left} ngày.`,createdAt:nowIso(),read:false};
    db.notifications.push(row);
    if(user.email) db.notificationOutbox.push({id:id('out'),key,channel:'email',to:user.email,type:row.type,title:row.title,message:row.message,status:'pending',createdAt:nowIso()});
    created++;
  }
  return created;
}

module.exports={ensureGrowth,findCoupon,quoteCoupon,redeemCoupon,createCoupon,startTrial,requestPlanChange,lifecycleSnapshot,campaignStats,expiryNotifications,subscriptionProration,cleanCode};
