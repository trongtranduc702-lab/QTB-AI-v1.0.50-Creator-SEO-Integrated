'use strict';
const dayKey=value=>{const n=new Date(value).getTime();return Number.isFinite(n)?new Date(n+7*3600000).toISOString().slice(0,10):''};
function dashboard(db,now=Date.now()){
 const today=dayKey(now),anchor=Date.parse(today+'T00:00:00+07:00'),days=Array.from({length:7},(_,i)=>({date:dayKey(anchor-(6-i)*86400000),requests:0}));
 const requests=db.requests||[],jobs=db.jobs||[],users=db.users||{},buckets=new Map(days.map(d=>[d.date,d]));
 for(const row of requests){const bucket=buckets.get(dayKey(row.createdAt));if(bucket)bucket.requests++}
 const recent=[...requests].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).slice(0,5).map(r=>({id:r.id,userName:r.userName||users[r.userId]?.name||r.userEmail||r.userId,status:r.status,createdAt:r.createdAt,amount:Number(r.amount)||0,coins:Number(r.coins)||0,kind:r.kind,planName:r.planName}));
 const pending=requests.filter(r=>r.status==='pending');
 return {success:true,generatedAt:new Date(now).toISOString(),timezone:'Asia/Ho_Chi_Minh',days,recent,pending:pending.length,pendingAmount:pending.reduce((n,r)=>n+(Number(r.amount)||0),0),withdrawalsPending:(db.withdrawals||[]).filter(r=>r.status==='pending').length,jobs:{queued:jobs.filter(j=>j.status==='queued').length,processing:jobs.filter(j=>['processing','running','rendering'].includes(j.status)).length,failed24h:jobs.filter(j=>j.status==='failed'&&new Date(j.failedAt||j.completedAt||j.finishedAt||j.updatedAt||j.createdAt).getTime()>=now-86400000).length}};
}
module.exports={dashboard};
