const assert=require('assert');
const growth=require('../server/services/growth-lifecycle');
const {activateSubscription}=require('../server/services/subscription');

const db={users:{u1:{balance:0,name:'Test',email:'u@example.com'}},requests:[],jobs:[],usage:[]};
const u=db.users.u1;
const c=growth.createCoupon(db,{code:'CREATOR10',kind:'percent',value:10,maxUses:5},'test');
let q=growth.quoteCoupon(db,'u1','creator10',{id:'m_creator',kind:'subscription',planId:'creator',amount:199000});
assert.equal(q.ok,true); assert.equal(q.discount,19900); assert.equal(q.finalAmount,179100);
growth.redeemCoupon(db,'u1',c.id,'req1');
assert.equal(db.coupons[0].uses,1); assert.equal(db.couponRedemptions.length,1);
q=growth.quoteCoupon(db,'u1','creator10',{id:'m_creator',kind:'subscription',planId:'creator',amount:199000});
assert.equal(q.ok,false);

const trial=growth.startTrial(db,'u1',u,'creator');
assert.equal(trial.ok,true); assert.equal(trial.subscription.planId,'creator');
assert.equal(growth.startTrial(db,'u1',u,'creator').ok,false);

// Simulate paid Basic then upgrade to Creator half-way through period.
u.subscription=activateSubscription(u,{planId:'basic',planName:'Cơ bản',durationDays:30,replaceCurrentPeriod:true},'paid1');
const end=new Date(Date.now()+15*86400000).toISOString(); u.subscription.endsAt=end; u.subscription.durationDays=30; u.subscription.trial=false;
const p=growth.subscriptionProration(u,{id:'m_creator',kind:'subscription',planId:'creator',amount:199000});
assert.equal(p.ok,true); assert.equal(p.replaceCurrentPeriod,true); assert(p.credit>45000 && p.credit<55000); assert(p.finalAmount<199000);
const down=growth.subscriptionProration(u,{id:'m_basic',kind:'subscription',planId:'basic',amount:99000});
assert.equal(down.ok,true); // same-plan renewal
const change=growth.requestPlanChange(db,'u1',u,'creator'); assert.equal(change.ok,true);

// Expiry reminder creates in-app + email outbox once.
u.subscription.endsAt=new Date(Date.now()+3*86400000).toISOString(); u.subscription.planId='basic'; u.subscription.planName='Cơ bản';
const n1=growth.expiryNotifications(db); assert.equal(n1,1); assert.equal(db.notifications.length,1); assert.equal(db.notificationOutbox.length,1);
const n2=growth.expiryNotifications(db); assert.equal(n2,0);
console.log('✅ v2.41 growth lifecycle OK');
