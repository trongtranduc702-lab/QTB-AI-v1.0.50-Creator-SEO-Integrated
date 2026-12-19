(()=>{
  'use strict';
  const $=id=>document.getElementById(id);
  const state={plan:null};
  const labels={title:'Mở đầu',metric:'Con số',steps:'Các bước',quote:'Trích dẫn',chart:'Biểu đồ',cta:'Kết thúc'};
  function status(text,type=''){const el=$('pmStatus');el.textContent=text||'';el.dataset.state=type}
  function textField(tag,value,placeholder){const el=document.createElement(tag);el.value=value||'';if(placeholder)el.placeholder=placeholder;return el}
  function renderPlan(){
    const plan=state.plan,box=$('pmPlan');box.replaceChildren();
    const title=textField('input',plan.title,'Tiêu đề video');title.className='pm-plan-title';title.maxLength=100;title.setAttribute('aria-label','Tiêu đề storyboard');title.addEventListener('input',()=>{plan.title=title.value});box.append(title);
    plan.scenes.forEach((scene,index)=>{
      const card=document.createElement('article');card.className='pm-scene';
      const number=document.createElement('span');number.className='pm-scene-num';number.textContent=String(index+1).padStart(2,'0');
      const fields=document.createElement('div');fields.className='pm-scene-fields';
      const kind=document.createElement('span');kind.className='pm-scene-type';kind.textContent=labels[scene.kind]||'Cảnh';
      const headline=textField('input',scene.headline,'Tiêu đề cảnh');headline.maxLength=120;headline.setAttribute('aria-label',`Tiêu đề cảnh ${index+1}`);headline.addEventListener('input',()=>{scene.headline=headline.value});
      const body=textField('textarea',scene.body,'Nội dung ngắn');body.maxLength=240;body.setAttribute('aria-label',`Nội dung cảnh ${index+1}`);body.addEventListener('input',()=>{scene.body=body.value});
      fields.append(kind,headline,body);card.append(number,fields);box.append(card);
    });
    box.hidden=false;$('pmPlanEmpty').hidden=true;$('pmRender').disabled=false;$('pmOutput').hidden=true;
  }
  document.querySelectorAll('[data-example]').forEach(button=>button.addEventListener('click',()=>{$('pmPrompt').value=button.dataset.example||'';$('pmPrompt').focus()}));
  $('pmGenerate').addEventListener('click',async()=>{
    const prompt=$('pmPrompt').value.trim();if(prompt.length<12){status('Hãy mô tả ý tưởng bằng ít nhất 12 ký tự.','error');return}
    const button=$('pmGenerate');button.disabled=true;$('pmRender').disabled=true;status('OpenAI đang chia ý tưởng thành các cảnh chuyển động…');
    try{const response=await fetch('/api/motion/prompt-plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt,duration:$('pmDuration').value,theme:$('pmTheme').value})});const data=await response.json();if(!response.ok||!data.success)throw Error(data.error||'Không tạo được storyboard.');state.plan=data.plan;renderPlan();status(`Đã tạo ${state.plan.scenes.length} cảnh. Bạn có thể chỉnh sửa trước khi render.`,'good')}
    catch(error){status(error.message||'Không tạo được storyboard.','error')}
    finally{button.disabled=false;$('pmRender').disabled=!state.plan}
  });
  $('pmRender').addEventListener('click',async()=>{
    if(!state.plan)return;const button=$('pmRender');button.disabled=true;$('pmGenerate').disabled=true;status('Remotion đang dựng các cảnh và xuất MP4. Có thể mất vài phút…');
    try{const response=await fetch('/api/motion/prompt-render',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({plan:state.plan,duration:$('pmDuration').value,ratio:$('pmRatio').value})});const data=await response.json();if(!response.ok||!data.success)throw Error(data.error||'Không render được video.');const video=$('pmVideo');video.src=data.url;video.load();$('pmDownload').href=data.url;$('pmDownload').download=data.name||'qtb-motion.mp4';$('pmOutputMeta').textContent=`${data.scenes} cảnh · ${data.duration} giây · ${data.ratio} · Remotion`;$('pmOutput').hidden=false;status('Video đã render xong.','good');if(!matchMedia('(prefers-reduced-motion: reduce)').matches)$('pmOutput').scrollIntoView({behavior:'smooth',block:'start'})}
    catch(error){status(error.message||'Không render được video.','error')}
    finally{button.disabled=false;$('pmGenerate').disabled=false}
  });
  fetch('/api/motion/prompt-status',{cache:'no-store'}).then(response=>response.json()).then(data=>{
    if(data.ready)status('OpenAI và Remotion sẵn sàng.','good');
    else if(!data.openai)status('Chưa cấu hình OPENAI_API_KEY trên máy chủ.','error');
    else if(!data.remotion)status('Máy chủ chưa cài Remotion dependencies trong template-engine.','error');
    else status('Dịch vụ tạo animation chưa sẵn sàng.','error');
  }).catch(()=>status('Không kiểm tra được trạng thái dịch vụ.','error'));
})();
