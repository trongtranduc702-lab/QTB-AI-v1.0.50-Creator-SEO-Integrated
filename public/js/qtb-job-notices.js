/* Pure transition reducer, shared by the browser and regression tests. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.QTBJobNotices=factory()})(typeof window==='undefined'?globalThis:window,()=>{
'use strict';
const ttl=48*60*60*1000;
function state(s){return ({completed:'done',success:'done',error:'failed',processing:'running',pending:'queued',starting:'running'})[s]||s}
function reconcile(previous,rows,at,since=at){
 const next={};const events=[];
 for(const [key,v] of Object.entries(previous||{}))if(v&&at-v.at<ttl)next[key]=v;
 for(const j of rows){const id=String(j.id||j.jobId||'');if(!id)continue;const key=j.kind+':'+id,s=state(j.status),old=next[key];
  // First snapshot is a baseline: don't flood a returning user with old jobs.
  const created=Date.parse(j.createdAt||'');
  if(['done','failed'].includes(s)&&((old&&old.status!==s&&['queued','running'].includes(old.status))||(!old&&Number.isFinite(created)&&created>=since&&created<=at)))events.push({key,status:s,title:String(j.originalName||j.modelTitle||j.label||j.title||'Công việc').slice(0,160),href:'/history.html?job='+encodeURIComponent(id)+'&kind='+encodeURIComponent(j.kind)});
  next[key]={status:s,at};
 }
 return {next:Object.fromEntries(Object.entries(next).sort((a,b)=>b[1].at-a[1].at).slice(0,500)),events};
}
return {reconcile,state};
});
