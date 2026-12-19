'use strict';
const fs=require('fs'),path=require('path');
const state=s=>['done','completed','success'].includes(s)?'done':['failed','error','expired'].includes(s)?'failed':['cancelled','canceled'].includes(s)?'cancelled':['running','processing','starting','cancelling'].includes(s)?'running':s==='refund_pending'?'refund_pending':'queued';
function created(t){const n=Number(t);return Number.isFinite(n)&&n>0?n:Date.parse(t)||0}
function createService({root,db,reference,referenceAI,threads,canProject=()=>false}={}){
 function tasks(owner){const rows=[],data=db();
  function add(kind,j,{title,href,action=null,progress=null,output=null}={}){const s=state(j.status);rows.push({key:kind+':'+j.id,id:j.id,kind,title:String(title||j.title||j.name||kind).slice(0,180),status:s,originalStatus:j.status,createdAt:created(j.createdAt||j.updatedAt),updatedAt:created(j.updatedAt||j.finishedAt||j.createdAt),progress:progress===null?null:Math.max(0,Math.min(100,Number(progress)||0)),error:String(j.error||'').slice(0,400),href,action,output:output&&/^\/(?:outputs|downloads|previews)\//.test(output)?output:null})}
  for(const j of data.jobs||[])if(j.userId===owner)add('ai',j,{title:(j.engine==='demo'?'Demo · ':'')+(j.modelTitle||'AI'),href:'/ai.html',progress:j.engine==='real'&&Number.isFinite(Number(j.progress))?Number(j.progress):null,action:j.status==='queued'?{label:'Hủy',url:`/api/jobs/${j.id}/cancel`,body:{}}:null,output:j.outputUrl});
  for(const j of data.usage||[])if(j.userId===owner&&j.type==='tts')add('tts',j,{title:'Giọng đọc · '+(j.chars||0)+' ký tự',href:'/tts.html'});
  for(const j of data.mediaJobs||[])if(j.ownerId===owner)add('media',j,{title:j.title,href:'/'+({music:'music',enhance:'enhance',background:'background'}[j.kind]||'download')+'.html',progress:j.progress,output:j.outputUrl});
  for(const j of data.downloads||[])if(j.userId===owner)add('download',j,{title:j.title||'Tải video',href:'/download.html',progress:j.progress,output:j.outputUrl});
  for(const j of data.vietsubs||[])if(j.userId===owner)add('vietsub',j,{title:j.originalName||'Phụ đề video',href:'/vietsub.html',progress:j.progress,output:j.outputUrl});
  try{for(const j of reference.list(owner))add('reference',j,{title:'Tách cảnh · '+(j.name||'Video mẫu'),href:'/video60.html?reference='+encodeURIComponent(j.id),action:['queued','running'].includes(j.status)?{label:'Hủy',url:`/api/video60/reference-jobs/${j.id}/cancel`,body:{}}:null})}catch(_){}
  try{for(const j of referenceAI.list(owner))if(j.status!=='quoted')add('reference-ai',j,{title:'AI video mẫu',href:'/video60.html?reference='+encodeURIComponent(j.referenceId),action:['queued','running'].includes(j.status)?{label:'Hủy và hoàn Coin',url:`/api/video60/reference-ai/${j.id}/cancel`,body:{}}:null})}catch(_){}
  try{for(const p of threads.list(owner)){const full=threads.get(owner,p.id),j=full.job;if(j)add('threads',j,{title:full.title+' · '+({voice:'Giọng đọc',read:'Nhận chữ',render:'Xuất video'}[j.kind]||j.kind),href:'/threads.html?project='+p.id,progress:j.total>0?j.current/j.total*100:null,action:['queued','running'].includes(j.status)?{label:'Hủy',url:`/api/motion/threads-jobs/${j.id}/cancel`,body:{}}:['failed','cancelled'].includes(j.status)?{label:'Thử lại',url:`/api/motion/threads-projects/${p.id}/jobs`,body:{kind:j.kind,revision:full.revision}}:null,output:full.output?.url})}}catch(_){}
  const folder=path.join(root,'creator-render-jobs');try{for(const id of fs.readdirSync(folder).filter(n=>/^[a-f0-9]{20}$/.test(n))){try{const j=JSON.parse(fs.readFileSync(path.join(folder,id,'status.json')));if(j.ownerId!==owner)continue;add('creator',j,{title:j.label||j.sourceName||'Creator',href:'/video60.html?renderJob='+id+(j.projectId?'&project='+encodeURIComponent(j.projectId):''),progress:j.progress,output:j.outputUrl,action:['queued','running'].includes(j.status)?{label:'Hủy',url:`/api/video60/render-job/${id}/cancel`,body:{}}:['failed','cancelled'].includes(j.status)?{label:'Thử lại',url:`/api/video60/render-job/${id}/retry`,body:{}}:null})}catch(_){}}}catch(_){}
  return rows.sort((a,b)=>b.createdAt-a.createdAt).slice(0,200);
 }
 return {tasks};
}
module.exports={createService,state};
