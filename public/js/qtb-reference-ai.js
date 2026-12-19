(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 let referenceId='',referenceReady=false,job=null,quote=null,version=0,timer=0,busy=false;
 const active=q=>['queued','running','cancelling','refund_pending'].includes(q?.status);
 function message(text){$('referenceAiMessage').textContent=text}
 async function api(url,init){const response=await fetch(url,{cache:'no-store',...init});const data=await response.json().catch(()=>({}));if(!response.ok||!data.success)throw Error(data.error||'Không kết nối được máy chủ. Bấm Làm mới trạng thái trước khi thử lại.');return data}
 function payload(){return {referenceId,brief:$('referenceAiBrief').value.trim(),duration:Number($('referenceAiDuration').value),ratio:$('referenceAiRatio').value}}
 function controls(){
  const locked=busy||active(job);$('referenceAiQuote').disabled=locked||!referenceReady;
  for(const id of ['referenceAiBrief','referenceAiDuration','referenceAiRatio'])$(id).disabled=locked;
  $('referenceAiConfirm').hidden=!quote||job?.status!=='quoted';$('referenceAiConfirm').disabled=locked;
  $('referenceAiCancel').hidden=!active(job);$('referenceAiCancel').disabled=busy||job?.status==='refund_pending'||job?.status==='cancelling';
  $('referenceAiImport').disabled=busy||job?.status!=='done';
  $('referenceAiApply').disabled=busy||job?.status!=='done'||window.QTBSceneDirector?.exportPlan?.()?.referenceAIJobId!==job?.id;
  $('referenceAiActivity').hidden=!locked;
 }
 function paragraph(parent,text){const p=document.createElement('p');p.textContent=text;parent.append(p);return p}
 function draw(){controls();const output=$('referenceAiResult');output.replaceChildren();
  if(!job)return;
  if(job.status==='quoted'){
   $('referenceAiPrice').textContent=`Giá chốt: ${job.coins} Coin cho ${job.frames} ảnh đại diện và một storyboard. Báo giá hết hạn lúc ${new Date(job.expiresAt).toLocaleTimeString('vi-VN')}.`;
   $('referenceAiConfirm').textContent=`Đồng ý dùng ${job.coins} Coin và chạy AI`;
   message('Chưa trừ Coin. Chỉ chạy khi bạn bấm nút xác nhận.');return;
  }
  if(active(job)){message(job.status==='refund_pending'?'Kết quả chưa hoàn tất; Coin đang chờ hoàn. Bấm Làm mới để theo dõi.':job.status==='queued'?'Đã nhận lượt AI, đang chờ xử lý.':'AI đang giải thích ảnh và viết storyboard. Bạn có thể quay lại báo cáo này để xem kết quả.');return}
  if(job.status==='failed'||job.status==='cancelled'){message(`${job.error||'Lượt AI chưa hoàn tất.'} ${job.refundStatus==='refunded'?`Đã hoàn ${job.coins} Coin.`:job.refundStatus==='not_charged'?'Chưa trừ Coin.':'Kiểm tra trạng thái hoàn Coin.'} Lấy báo giá mới nếu muốn thử lại.`);return}
  if(job.status!=='done')return;
  $('referenceAiPrice').textContent=`Kết quả đã lưu · lượt gốc ${job.coins} Coin. Mở lại hoặc nhập vào Creator không trừ thêm Coin.`;
  paragraph(output,job.result.summary);paragraph(output,job.result.limitations);
  const labels={hook:'Mở đầu',product:'Sản phẩm',benefit:'Lợi ích',demo:'Minh họa',cta:'Kêu gọi hành động',other:'Khác'},confidence={low:'thấp',medium:'vừa',high:'cao'};
  for(const scene of job.result.observations){const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent=`Cảnh ${scene.index+1} · ${scene.start.toFixed(1)}–${scene.end.toFixed(1)}s · ${labels[scene.role]} · tin cậy ${confidence[scene.confidence]}`;details.append(summary);paragraph(details,scene.description);paragraph(details,'Bằng chứng trên ảnh: '+scene.evidence);output.append(details)}
  const heading=document.createElement('h4');heading.textContent=job.result.plan.title;output.append(heading);paragraph(output,'Mở đầu: '+job.result.plan.hook);
  for(const scene of job.result.plan.scenes){const section=document.createElement('section');const title=document.createElement('strong');title.textContent=`${scene.start.toFixed(1)}–${scene.end.toFixed(1)}s · ${scene.headline}`;section.append(title);paragraph(section,scene.narration);paragraph(section,'Hình cần chuẩn bị: '+scene.visualBrief);output.append(section)}
  message('Bản nháp đã sẵn sàng. Nhập vào Scene Director để sửa, rồi áp dụng vào video của bạn.');
 }
 function schedule(){clearTimeout(timer);if(active(job))timer=setTimeout(poll,1800)}
 async function poll(){const id=job?.id,token=version;if(!id)return;try{const data=await api(`/api/video60/reference-ai/${id}`);if(token!==version)return;job=data.job;draw();schedule()}catch(error){if(token===version)message(error.message)}}
 async function loadLatest(){const token=++version;clearTimeout(timer);if(!referenceReady)return;try{const data=await api(`/api/video60/reference-ai?referenceId=${encodeURIComponent(referenceId)}`);if(token!==version)return;job=data.job;quote=job?.status==='quoted'?job:null;if(job){$('referenceAiBrief').value=job.input.brief;$('referenceAiDuration').value=job.input.duration;$('referenceAiRatio').value=job.input.ratio}draw();schedule()}catch(error){if(token===version)message(error.message)}}
 function invalidate(){if(active(job))return;version++;clearTimeout(timer);job=null;quote=null;$('referenceAiPrice').textContent='Lấy báo giá để xem số Coin trước khi chạy.';$('referenceAiResult').replaceChildren();message('Nội dung đã đổi. Lấy báo giá mới; chưa có lời gọi AI nào được thực hiện.');controls()}
 async function quoteAction(){if(busy||!referenceReady)return;const input=payload();if(input.brief.length<30||input.brief.length>4000){message('Nhập từ 30 đến 4.000 ký tự về sản phẩm/chủ đề của bạn.');return}busy=true;controls();const token=++version;
  try{const data=await api('/api/video60/reference-ai/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});if(token!==version)return;job=data.job;quote=job.status==='quoted'?job:null;draw();if(data.cached)message('Đã mở kết quả cùng thông tin đã có. Không trừ thêm Coin.');schedule()}catch(error){message(error.message)}finally{busy=false;controls()}}
 async function confirmAction(){if(!quote||busy)return;const id=quote.id,coins=quote.coins,token=version;busy=true;controls();try{const data=await api(`/api/video60/reference-ai/${id}/start`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({acceptedCoins:coins})});if(token!==version)return;job=data.job;quote=null;draw();schedule()}catch(error){message(error.message)}finally{busy=false;controls()}}
 async function importAction(){if(job?.status!=='done')return;try{const accepted=window.QTBSceneDirector?.importReferencePlan?.(job.result.plan);if(!accepted){message('Bản nháp hiện tại được giữ.');return}message('Đã nhập vào Scene Director. Sửa tiêu đề/lời đọc rồi bấm Áp dụng vào video nguồn.');controls()}catch(error){message(error.message)}}
 async function applyAction(){if(job?.status!=='done'||busy)return;const draft=window.QTBSceneDirector?.exportPlan?.();if(draft?.referenceAIJobId!==job.id){message('Nhập bản nháp này vào Scene Director trước.');return}busy=true;controls();try{if(await window.QTBCreatorCore.applyReferenceAIStoryboard(job.id,draft)){message('Đã áp dụng vào video nguồn của bạn. Xem lại cảnh và âm thanh; TTS/render có chi phí riêng theo Creator.');$('planBox').scrollIntoView({behavior:'smooth',block:'start'})}}catch(error){message(error.message)}finally{busy=false;controls()}}
 function selected(detail){const changed=referenceId!==detail.id;referenceId=detail.id;referenceReady=detail.status==='done';if(changed){version++;clearTimeout(timer);job=null;quote=null;$('referenceAiResult').replaceChildren();$('referenceAiPrice').textContent='Lấy báo giá để xem số Coin trước khi chạy.';message(referenceReady?'Nhập thông tin sản phẩm mới để nhận báo giá.':'Tách cảnh video mẫu trước khi dùng AI.');controls();if(referenceReady)loadLatest()}else{controls();if(referenceReady&&!job)loadLatest()}}
 function install(){if(!$('referenceAiQuote')||!window.QTBReferenceAnalysis)return setTimeout(install,100);
  $('referenceAiQuote').onclick=quoteAction;$('referenceAiConfirm').onclick=confirmAction;$('referenceAiImport').onclick=importAction;$('referenceAiApply').onclick=applyAction;$('referenceAiRefresh').onclick=loadLatest;
  $('referenceAiCancel').onclick=async()=>{if(!job)return;const id=job.id,token=version;try{const data=await api(`/api/video60/reference-ai/${id}/cancel`,{method:'POST'});if(token!==version||job?.id!==id)return;job=data.job;draw();schedule()}catch(error){if(token===version)message(error.message)}};
  for(const id of ['referenceAiBrief','referenceAiDuration','referenceAiRatio'])$(id).addEventListener('input',invalidate);
  window.addEventListener('qtb:reference-selected',e=>selected(e.detail));const ref=window.QTBReferenceAnalysis.current();selected({id:ref?.id||'',status:ref?.status||'empty'});
  window.addEventListener('pagehide',()=>clearTimeout(timer));window.addEventListener('pageshow',()=>schedule());
 }
 install();
})();
