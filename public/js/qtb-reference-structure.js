(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.QTBReferenceStructure=factory()})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function apply(plan,report,sourceDuration){
    if(!Array.isArray(plan?.scenes)||!plan.scenes.length)throw Error('Tạo storyboard bằng video nguồn của bạn trước.');
    if(plan.templateLock||plan.templateId)throw Error('Mẫu đang khóa bố cục. Chọn chế độ dựng tự do trước khi áp dụng nhịp mẫu.');
    const scenes=report?.scenes,total=Number(report?.duration),limit=Number(sourceDuration);
    if(!Array.isArray(scenes)||!scenes.length||scenes.length>18||!Number.isFinite(total)||total<=0||total>60)throw Error('Báo cáo phân cảnh không hợp lệ.');
    let previous=0;
    for(const scene of scenes){if(!Number.isFinite(scene.start)||!Number.isFinite(scene.end)||Math.abs(scene.start-previous)>.001||scene.end<=scene.start||scene.end>total+.001)throw Error('Mốc cảnh trong báo cáo không hợp lệ.');previous=scene.end}
    if(Math.abs(previous-total)>.001)throw Error('Báo cáo chưa bao phủ hết video.');
    const start=Math.min(...plan.scenes.map(s=>Number(s.start))),end=Math.max(...plan.scenes.map(s=>Number(s.end)));
    const duration=Math.min(60,end-start);
    if(!Number.isFinite(start)||!Number.isFinite(end)||!Number.isFinite(limit)||start<0||end>limit+.01||duration<.8)throw Error('Video nguồn chưa có thời lượng hợp lệ. Hãy tạo lại storyboard.');
    // Merge reference cuts if adapting to a shorter source would create tiny clips.
    let boundaries=scenes.map(s=>s.start/total*duration);boundaries.push(duration);
    for(let i=1;i<boundaries.length-1;)if(boundaries[i]-boundaries[i-1]<.8||duration-boundaries[i]<.8)boundaries.splice(i,1);else i++;
    const output=JSON.parse(JSON.stringify(plan));
    output.scenes=boundaries.slice(0,-1).map((value,i)=>{
      const original=plan.scenes[Math.min(plan.scenes.length-1,Math.floor(value/duration*plan.scenes.length))];
      return {...JSON.parse(JSON.stringify(original)),start:start+value,end:start+boundaries[i+1],sceneRole:i===0?'hook':i===boundaries.length-2?'ending':'body',transition:'cut',referenceTiming:true};
    });
    output.totalSeconds=duration;output.referenceStructure={method:'scene-timing',referenceDuration:total,sceneCount:output.scenes.length};
    output.summary='Đã áp dụng nhịp cắt từ video mẫu lên khoảng video nguồn đã chọn. Kiểm tra lại chữ, âm thanh và nội dung từng cảnh trước khi xuất.';
    return output;
  }
  return {apply};
});
