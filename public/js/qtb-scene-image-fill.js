/* Missing-scene image generation reuses the existing billed image jobs and asset uploads. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.QTBSceneImageFill=factory(root)})(typeof window==='undefined'?null:window,function(w){
'use strict';
const missing=s=>!!s&&!s.assetId&&!s.assetLocked&&!s.useMedia&&!(Number.isInteger(s.assetIndex)&&s.assetIndex>=0);
const fingerprint=s=>JSON.stringify([s.id,s.text,s.headline,s.assetHint]);
function canAttach(current,snapshot){return missing(current)&&fingerprint(current)===fingerprint(snapshot)}
if(!w)return {missing,canAttach};
let busy=false,stop=false;const pending=new Map();
const builder=()=>w.QTBSmartSceneBuilder,project=()=>w.QTBCreatorUnified?.projectId||'';
const storage=()=>{try{return w.localStorage}catch(_){return null}};
const requestStoreKey=key=>'qtb:scene-image-request:'+key;
function readRequestKey(key){try{return storage()?.getItem(requestStoreKey(key))||''}catch(_){return ''}}
function saveRequestKey(key,value){try{storage()?.setItem(requestStoreKey(key),value)}catch(_){}}
function clearRequestKey(key){try{storage()?.removeItem(requestStoreKey(key))}catch(_){}}
function newRequestKey(){return 'scene_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,12)}
function message(t){builder()?.imageStatus?.(t)}
async function api(url,init={}){const r=await w.fetch(url,init);const d=await r.json();if(!r.ok||d.success===false)throw Error(d.error||'Yêu cầu không thành công.');return d}
const json=data=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
function currentScene(s){return builder()?.getPlan?.()?.scenes?.find(x=>x.id===s.id)}
async function run(){
 if(busy)return;busy=true;stop=false;
 try{
  const pid=project();if(!pid)throw Error('Hãy mở hoặc lưu dự án trước.');
  const scenes=(builder()?.getPlan?.()?.scenes||[]).filter(missing).slice(0,10);
  if(!scenes.length){message('Các cảnh đã có ảnh/video. Bạn vẫn có thể thay ảnh thủ công.');return}
  const ratio=w.document.getElementById('ratio')?.value||'9:16';
  const quality='medium';
  const quote=await api('/api/jobs/scene-image-quote?quality='+encodeURIComponent(quality)+'&ratio='+encodeURIComponent(ratio));
  if(!w.confirm(`Tạo ảnh Medium cho tối đa ${scenes.length} cảnh còn thiếu? Tối đa ${scenes.length*quote.coinCost} Credits. Ảnh bạn đã chọn được giữ lại.`))return;
  let assigned=0;
  for(const snapshot of scenes){
   if(stop||project()!==pid)break;
   if(!canAttach(currentScene(snapshot),snapshot))continue;
   const key=pid+':'+fingerprint(snapshot);
   let entry=pending.get(key);
   if(!entry){const requestKey=readRequestKey(key)||newRequestKey();saveRequestKey(key,requestKey);entry={uncertain:false,requestKey};pending.set(key,entry)}
   if(!entry.job){
    entry.uncertain=true;
    const prompt=`Create one illustration for this video scene. No text, logos or watermark. Scene: ${snapshot.headline||''}. ${snapshot.text||''}. Visual direction: ${snapshot.assetHint||''}. Compose for ${w.document.getElementById('ratio')?.value||'9:16'}.`.slice(0,3500);
    const d=await api('/api/jobs',{...json({modelTitle:'Creator Scene Image',modelType:'image',provider:quote.provider,model:quote.model,prompt,projectId:pid,maxCoinCost:quote.coinCost,quality:quote.quality||quality,ratio:quote.ratio||ratio,size:quote.size,clientRequestId:entry.requestKey}),headers:{'Content-Type':'application/json','X-Idempotency-Key':entry.requestKey}});
    entry.job=d.job;
    if(!entry.job?.id)throw Error('Chưa nhận được mã công việc. Hãy kiểm tra Công việc.');
    entry.uncertain=false;
   }
   let job=entry.job;message(`Đang tạo ảnh cảnh ${scenes.indexOf(snapshot)+1}/${scenes.length}. Có thể dừng các cảnh tiếp theo.`);
   for(let i=0;i<120&&!['done','completed','failed','cancelled'].includes(job.status);i++){
    await new Promise(r=>setTimeout(r,1500));const d=await api('/api/jobs/'+encodeURIComponent(job.id));job=d.job||d;entry.job=job;
   }
   if(!['done','completed'].includes(job.status)||!job.outputUrl)throw Error(`Công việc ${job.id} chưa có ảnh hoàn tất. Xem Công việc; bấm lại sẽ kiểm tra mã cũ.`);
   if(project()!==pid)break;
   if(!entry.asset){
    const url=new URL(job.outputUrl,w.location.href);if(url.origin!==w.location.origin)throw Error('Ảnh chưa được lưu trên máy chủ. Xem Công việc để lấy kết quả.');
    const response=await w.fetch(url.href);if(!response.ok)throw Error('Chưa tải được ảnh đã tạo.');
    const blob=await response.blob();if(!/^image\/(png|jpeg|webp)$/.test(blob.type)||blob.size>20*1024*1024)throw Error('Ảnh trả về không đúng định dạng hoặc quá lớn.');
    const form=new FormData();form.append('projectId',pid);form.append('assets',blob,`ai-scene-${job.id}.${blob.type==='image/png'?'png':blob.type==='image/webp'?'webp':'jpg'}`);
    const result=await api('/api/video60/creator-assets',{method:'POST',body:form});entry.asset=result.assets?.[0];
    if(!entry.asset?.id)throw Error('Chưa lưu được ảnh vào thư viện.');
   }
   await w.QTBCreatorSuite?.loadAssets?.(true);
   if(project()===pid&&canAttach(currentScene(snapshot),snapshot)&&builder()?.attachGenerated?.(snapshot,entry.asset.id)){assigned++;clearRequestKey(key);pending.delete(key)}
  }
  message(`Đã gán ${assigned} ảnh AI. Ảnh tải lên vẫn được giữ; bạn có thể thay ảnh từng cảnh. ${stop?'Đã dừng các cảnh tiếp theo.':''}`);
 }catch(e){message(e.message||'Không tạo được ảnh. Kiểm tra Công việc trước khi thử lại.')}finally{busy=false}
}
return {missing,canAttach,run,stop(){stop=true;message('Sẽ dừng sau công việc đang chạy. Ảnh đã tạo vẫn được giữ.')}};
});
