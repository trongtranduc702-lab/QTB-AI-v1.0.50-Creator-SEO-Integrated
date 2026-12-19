(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.QTBQubiContinuity=factory()})(typeof window==='undefined'?globalThis:window,()=>{
'use strict';
const key='qtb:qubi-last-job:v1',ttl=48*60*60*1000;
function create(storage,now=()=>Date.now()){
 let owner=null,pending=null;
 function read(){try{const r=JSON.parse(storage.getItem(key)||'null');return r&&r.owner===owner&&now()-r.at>=0&&now()-r.at<ttl?r:null}catch{return null}}
 function clear(){try{storage.removeItem(key)}catch{}}
 function track(kind,id){if(['creator','vietsub','download'].includes(kind)&&id){pending={kind,id:String(id)};if(owner)try{storage.setItem(key,JSON.stringify({owner,...pending,at:now()}))}catch{}}}
 function sync(userId,rows){
  const next=String(userId||'');if(owner!==null&&owner!==next){clear();pending=null}owner=next;
  if(!owner){clear();pending=null;return null}
  const saved=read(),wanted=pending||saved;if(!wanted)return null;
  // Only authenticated, freshly read user rows can restore or save the job.
  const row=rows.find(j=>j.kind===wanted.kind&&String(j.id||j.jobId)===wanted.id);
  if(!row)return null;
  const record={owner,kind:wanted.kind,id:wanted.id,at:now()};try{storage.setItem(key,JSON.stringify(record))}catch{}
  pending=null;return {kind:record.kind,jobId:record.id,status:row.status,error:row.error||''};
 }
 return {track,sync,clear};
}
return {create};
});
