(() => {
  'use strict';
  const $=id=>document.getElementById(id),core=()=>window.QTBCreatorCore;
  let current=null,timer=0,requestVersion=0,submitting=false;
  const active=job=>['queued','running','cancelling'].includes(job?.status);
  function message(text){$('referenceMessage').textContent=text}
  async function api(url,init){const response=await fetch(url,{cache:'no-store',...init});const data=await response.json().catch(()=>({}));if(!response.ok||!data.success)throw Error(data.error||'Không kết nối được máy chủ.');return data}
  function draw(job){
    current=job;window.dispatchEvent(new CustomEvent('qtb:reference-selected',{detail:{id:job?.id||'',status:job?.status||'empty'}}));const running=active(job),result=job?.result;
    $('referenceStart').disabled=submitting||running;
    $('referenceCancel').hidden=!running;$('referenceCancel').disabled=job?.status==='cancelling';
    $('referenceApply').disabled=!result;$('referenceDownload').disabled=!result;
    $('referenceActivity').hidden=!running;
    const grid=$('referenceScenes');grid.replaceChildren();$('referenceSummary').textContent='';
    if(!job)return;
    const states={queued:`Đang chờ xử lý${job.queuePosition?` · vị trí ${job.queuePosition}`:''}. Tác vụ render đang chạy được ưu tiên hoàn tất.`,running:job.stage==='probe'?'Đang kiểm tra video…':job.stage==='scan'?`Đang tìm điểm cắt${job.scannedSeconds?` · đã thấy mốc ${job.scannedSeconds.toFixed(1)} giây`:''}…`:`Đang tạo ảnh từng cảnh · ${job.framesReady||0} ảnh đã xong…`,cancelling:'Đang dừng xử lý…',failed:job.error||'Không phân tích được video.',cancelled:'Đã hủy. Bạn có thể chọn video và thử lại.',done:'Phân tích hoàn tất. Bạn có thể xem lại từng điểm cắt trước khi áp dụng.'};
    message(states[job.status]||'Đang đọc trạng thái…');
    if(result){
      $('referenceSummary').textContent=`${result.sceneCount} cảnh · ${result.duration.toFixed(1)} giây · trung bình ${result.averageSceneSeconds.toFixed(1)} giây/cảnh · nhịp ${result.pace.toLowerCase()}. ${result.note}`;
      for(const scene of result.scenes){const card=document.createElement('figure'),img=document.createElement('img'),caption=document.createElement('figcaption');img.src=scene.thumbnail;img.alt=`Ảnh đại diện cảnh ${scene.index+1}`;img.loading='lazy';img.width=480;img.height=270;caption.textContent=`Cảnh ${scene.index+1} · ${scene.start.toFixed(2)}–${scene.end.toFixed(2)}s · ${scene.seconds.toFixed(2)}s`;card.append(img,caption);grid.append(card)}
    }
  }
  function schedule(){clearTimeout(timer);if(!active(current))return;timer=setTimeout(poll,1800)}
  async function poll(){const id=current?.id,version=requestVersion;if(!id)return;try{const data=await api(`/api/video60/reference-jobs/${encodeURIComponent(id)}`);if(version!==requestVersion)return;draw(data.job);schedule()}catch(error){if(version!==requestVersion)return;message(error.message+' Bấm Làm mới để kết nối lại.');$('referenceCancel').hidden=false;$('referenceCancel').disabled=false}}
  async function loadJobs(preferred){
    const version=++requestVersion;clearTimeout(timer);const data=await api('/api/video60/reference-jobs');if(version!==requestVersion)return;const select=$('referenceHistory');select.replaceChildren();
    const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Chọn báo cáo đã lưu trong 24 giờ';select.append(placeholder);
    for(const job of data.jobs){const option=document.createElement('option');option.value=job.id;option.textContent=`${job.name} · ${new Date(job.createdAt).toLocaleString('vi-VN')} · ${job.status==='done'?'hoàn tất':job.status==='failed'?'lỗi':job.status==='cancelled'?'đã hủy':'đang xử lý'}`;select.append(option)}
    const job=data.jobs.find(j=>j.id===preferred)||data.jobs.find(active)||(!preferred?data.jobs[0]:null);
    select.value=job?.id||'';draw(job||null);schedule();
    if(!job)message('Chọn video mẫu ở phía trên rồi bấm Tách cảnh. Báo cáo được lưu riêng trong 24 giờ.');
  }
  async function start(){
    if(submitting)return;const file=core()?.state?.refFile;
    if(!file){message('Chọn video mẫu ở khung phía trên trước.');return}
    if(file.size>80*1024*1024){message('Video mẫu tối đa 80 MB. Hãy giảm dung lượng rồi thử lại.');return}
    submitting=true;requestVersion++;clearTimeout(timer);$('referenceHistory').disabled=true;$('referenceRefresh').disabled=true;$('referenceStart').disabled=true;message('Đang tải video mẫu lên máy chủ…');
    try{const form=new FormData();form.append('referenceVideo',file,file.name);const data=await api('/api/video60/reference-jobs',{method:'POST',body:form});draw(data.job);await loadJobs(data.job.id)}catch(error){message(error.message)}finally{submitting=false;$('referenceHistory').disabled=false;$('referenceRefresh').disabled=false;$('referenceStart').disabled=active(current);schedule()}
  }
  async function apply(){
    if(!current?.result)return;
    const button=$('referenceApply');button.disabled=true;
    try{const applied=await core().applyReferenceTiming(current.result);if(!applied){message('Đã giữ nguyên storyboard hiện tại.');return}message('Đã áp dụng nhịp mẫu vào storyboard của bạn. Xem và sửa từng cảnh trước khi xuất.');$('planBox').scrollIntoView({behavior:'smooth',block:'start'})}catch(error){message(error.message)}finally{button.disabled=!current?.result}
  }
  function install(){
    if(!core())return setTimeout(install,100);
    $('referenceStart').addEventListener('click',start);
    $('referenceApply').addEventListener('click',apply);
    $('referenceFreeMode').addEventListener('click',async()=>{try{if(await core().beginReferenceFreeMode()){message('Đã chuyển sang dựng tự do. Tạo storyboard từ video của bạn rồi áp dụng nhịp mẫu.');$('planBtn').scrollIntoView({behavior:'smooth',block:'center'})}}catch(error){message(error.message)}});
    $('referenceRefresh').addEventListener('click',()=>loadJobs(current?.id).catch(e=>message(e.message)));
    $('referenceHistory').addEventListener('change',async()=>{const id=$('referenceHistory').value;requestVersion++;clearTimeout(timer);if(!id){draw(null);return}try{const data=await api(`/api/video60/reference-jobs/${encodeURIComponent(id)}`);if(id!==$('referenceHistory').value)return;draw(data.job);schedule()}catch(error){message(error.message)}});
    $('referenceCancel').addEventListener('click',async()=>{if(!current)return;const id=current.id;try{const data=await api(`/api/video60/reference-jobs/${encodeURIComponent(id)}/cancel`,{method:'POST'});if(current?.id!==id)return;draw(data.job);schedule()}catch(error){message(error.message)}});
    $('referenceDownload').addEventListener('click',()=>{if(!current?.result)return;const blob=new Blob([JSON.stringify(current.result,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='qtb-video-mau.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
    loadJobs(new URLSearchParams(location.search).get('reference')||undefined).catch(error=>message(error.message));
    window.addEventListener('pagehide',()=>clearTimeout(timer));
    window.addEventListener('pageshow',()=>{if(active(current))schedule()});
  }
  window.QTBReferenceAnalysis={current:()=>current};
  install();
})();
