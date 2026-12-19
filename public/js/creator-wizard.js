(()=>{'use strict';
const $=id=>document.getElementById(id),draftKey='qtb_creator_wizard_v1';
let storageKey=null;
let state={step:1,script:'',template_id:'',duration:30,orientation:'9:16',language:'vi',voice:'',scenes:[],projectId:null,revision:null,paperVoice:true,paperFps:30,exportId:null,templateSource:'',character:null};
let templates=[],aiBusy=false,exportBusy=false,exportWatch=null;
let agentAvailability=null;
const sampleGallery=$('creatorSamples');
const samplePlayer=$('creatorSamplePlayer');
const sceneImages=new Map(), sceneUploads=new Map();
const catalog=window.QTBVoiceCatalog;
const MAX_TRAMAI_IMAGES=25;
let bulkUpload=false,characterUpload=false;
const urlParams=new URLSearchParams(location.search);
let previewOnly=urlParams.get('demo')==='1';
const accessReady=fetch('/auth/me',{cache:'no-store'}).then(response=>{
  if(!response.ok)throw Error('Không xác minh được phiên.');
  return response.json();
}).catch(()=>({previewOnly:true})).then(account=>{
  previewOnly ||= account.previewOnly===true;
  storageKey=previewOnly?draftKey+':preview':account.user?.userId?draftKey+':'+account.user.userId:draftKey;
  load();
  if(previewOnly){state.projectId=null;state.revision=null;state.exportId=null}
  syncDraftFields();
  syncModeCards();
  updateSummary();
});
function requireEditor(){
 if(!previewOnly)return true;
 $('creatorGuest').scrollIntoView({block:'nearest'});
 $('creatorGuest').querySelector('a').focus({preventScroll:true});
 say('Đăng nhập Google để dùng tính năng này.');
 return false;
}
const isTramai=()=>currentTemplate()?.kind==='tramai';
const isSkill=()=>currentTemplate()?.kind==='skill';
const isCharacter=()=>currentTemplate()?.kind==='character-25d';
const timedByVoice=()=>isTramai()||isSkill()||isCharacter();
const imageMode=()=>isTramai()?'required':currentTemplate()?.images||'optional';
const batchImages=()=>timedByVoice()&&imageMode()!=='none';
const canExport=()=>timedByVoice()||currentTemplate()?.kind==='paper-cut';

function say(m){$('message').textContent=m||''}function save(){try{if(storageKey)localStorage.setItem(storageKey,JSON.stringify(state))}catch(_){}}function load(){try{let x=JSON.parse(localStorage.getItem(storageKey)||'null');if(x&&typeof x==='object')state={...state,...x,step:1}}catch(_){}}
function currentTemplate(){return templates.find(t=>t.id===state.template_id)}function story(){return {template_id:state.template_id,orientation:state.orientation,duration:Number(state.duration),language:state.language,voice:state.voice,...(isCharacter()&&state.character?{character:state.character}:{}),scenes:state.scenes.map(({id,text,seconds,action})=>({id,text,seconds:Number(seconds),...(isCharacter()&&action?{action}:{})}))}}function updateSummary(){
 const template=currentTemplate();
 const provider=template?.aiProvider;
 const paper=template?.kind==='paper-cut';
 const trama=isTramai();
 const synchronized=timedByVoice();
 const total=state.scenes.reduce((sum,scene)=>sum+(Number(scene.seconds)||0),0);
 $('sumTemplate').textContent=template?.name||'Chưa chọn';
 $('sumDuration').textContent=synchronized&&state.paperVoice?'Tối đa '+state.duration+' giây':(canExport()&&state.scenes.length?Number(total.toFixed(2)):state.duration)+' giây';
 $('sumRatio').textContent=state.orientation;
 $('sumPrice').textContent=canExport()?(state.paperVoice?'Báo giá khi xuất':'Render nội bộ'):
   template?.price_coin!=null?template.price_coin+' Coin':'Chưa có giá';
 $('exportInfo').textContent=`${template?.name||'Chưa chọn mẫu'} · ${$('sumDuration').textContent} · ${state.orientation} · ${state.scenes.length} cảnh${paper?' · '+state.paperFps+' FPS':synchronized?' · 30 FPS':''}`;
 $('creatorGuest').hidden=!previewOnly;
 $('creatorCharacter').hidden=!isCharacter();
 $('storyAi').hidden=!provider;
 if(isCharacter())refreshCharacter();
 $('voicePreview').disabled=previewOnly;
 $('saveCreatorProject').disabled=previewOnly;
 $('aiWrite').textContent=provider?'Lập cảnh bằng QTB.AI':'Lập cảnh bằng AI QTB.AI';
 $('aiWrite').disabled=aiBusy||previewOnly;
 $('tramaiTry').hidden=!trama||previewOnly;
 $('paperSettings').hidden=!canExport();
 $('paperFpsSetting').hidden=!paper;
 $('creatorImages').hidden=!batchImages();
 $('storyHint').textContent=isCharacter()?(state.character?.image?'Chọn hành động cho nhân vật và sửa lời đọc từng cảnh.':'Chọn hành động của Kim. Viết “Kim:” trên dòng riêng cho câu Kim nói và “Dẫn:” cho lời người kể.'):batchImages()
   ? (imageMode()==='required'?'Chọn một ảnh cho mỗi cảnh rồi kiểm tra lời đọc đi cùng.':'Thêm ảnh cho các cảnh cần minh họa. Các cảnh còn lại dùng đồ họa của mẫu.')
   : 'Chỉnh lời đọc và thời lượng cho từng cảnh.';
 $('creatorImageHint').textContent='Ảnh được gán lần lượt từ cảnh 1. Kiểm tra ảnh và lời đọc bên dưới. Ảnh dùng trong phiên này.';
 $('creatorImageCount').textContent=state.scenes.filter(scene=>sceneImages.has(scene.id)).length+' / '+MAX_TRAMAI_IMAGES;
 $('voiceTimingHint').hidden=!synchronized;
 $('voiceTimingHint').textContent=state.paperVoice
   ? (isCharacter()&&!state.character?.image?'Miệng Kim cử động ở câu bắt đầu bằng “Kim:”. Mọi câu dùng giọng ElevenLabs đã chọn. ':'')+'Video chuyển cảnh khi lời đọc kết thúc. Giới hạn toàn video là '+state.duration+' giây.'
   : 'Video dùng thời lượng từng cảnh ở bước 3.';
 $('paperVoice').checked=state.paperVoice;
 $('paperFps').value=state.paperFps;
 $('exportNotice').textContent=paper
   ? 'Xuất toàn bộ storyboard, tối đa 12 cảnh và 3 phút. Lời đọc dùng giọng đã chọn ở bước 1.'
   : trama?'Xuất video dọc 9:16 từ storyboard, mỗi cảnh một ảnh.'
   : isCharacter()?'Three.js dựng nhân vật và camera theo hành động đã chọn. Xuất MP4 30 FPS.'
   : template?.scene3d?'Remotion dựng cảnh bằng camera và ánh sáng 3D.'
   : isSkill()?'Xuất MP4 với '+(imageMode()==='required'?'một ảnh mỗi cảnh':imageMode()==='none'?'chuyển động chữ':'ảnh hoặc đồ họa của mẫu')+'.':'Chọn một mẫu có hỗ trợ xuất video.';
 $('exportButton').disabled=!canExport()||exportBusy||previewOnly;
 const agentEligible=provider==='Claude';
 $('agentExport').hidden=!agentEligible||previewOnly;
 const agentReady=agentAvailability?.id===template?.id&&agentAvailability?.ready;
 $('exportButton').className=agentEligible?'subtle':'primary';
 $('exportButton').textContent=agentEligible?'Xuất bằng mẫu có sẵn':'Xuất MP4';
 $('exportWithClaude').disabled=!agentEligible||!agentReady||exportBusy||previewOnly;
 if(agentEligible)$('agentExportStatus').textContent=agentReady?'Bộ dựng nâng cao QTB.AI sẽ dựng MP4 theo mẫu đã chọn.':
   agentAvailability?.id===template.id?(agentAvailability.reason||'Đang kiểm tra bộ dựng nâng cao…'):'Đang kiểm tra bộ dựng nâng cao…';
 $('summaryButton').disabled=!canExport()||exportBusy||state.step!==4||previewOnly;
}

async function checkClaudeWorker(){
 const template=currentTemplate();
 if(template?.aiProvider!=='Claude'||previewOnly)return;
 const check={id:template.id,ready:false,reason:''};
 agentAvailability=check;
 updateSummary();
 try{
   const response=await fetch('/api/creator/agent-status?templateId='+encodeURIComponent(template.id),{cache:'no-store'});
   const result=await response.json();
   if(!response.ok||!result.success)throw Error(result.error||'Không kiểm tra được bộ dựng nâng cao.');
   Object.assign(check,{ready:result.ready===true,reason:String(result.reason||'')});
 }catch(error){check.reason=error.message;}
 if(agentAvailability===check)updateSummary();
}
const sampleChoices=sampleGallery.querySelectorAll('[data-sample]');
sampleChoices.forEach(button=>{
 button.onclick=()=>{
   const selected=button.getAttribute('aria-pressed')==='true';
   $('creatorSampleStatus').textContent='';
   if(!selected){
     sampleChoices.forEach(choice=>choice.setAttribute('aria-pressed',String(choice===button)));
     samplePlayer.dataset.format=button.dataset.format||'landscape';
     samplePlayer.poster=button.querySelector('img').src;
     samplePlayer.setAttribute('aria-label',button.querySelector('strong').textContent);
     samplePlayer.src=button.dataset.sample;
     samplePlayer.hidden=false;
   }
   samplePlayer.play().catch(error=>{
     if(error.name==='NotAllowedError'&&button.getAttribute('aria-pressed')==='true'){
       $('creatorSampleStatus').textContent='Bấm nút phát trên video để xem.';
     }
   });
   samplePlayer.scrollIntoView({block:'nearest'});
 };
});
sampleGallery.addEventListener('toggle',()=>{if(!sampleGallery.open)samplePlayer.pause()});
samplePlayer.addEventListener('error',()=>{$('creatorSampleStatus').textContent='Chưa mở được video mẫu. Hãy thử tải lại trang.';});
function show(step){state.step=step;document.querySelectorAll('[data-panel]').forEach(x=>x.hidden=Number(x.dataset.panel)!==step);document.querySelectorAll('[data-step]').forEach(x=>{const n=Number(x.dataset.step);x.classList.toggle('active',n===step);x.disabled=n>step;x.setAttribute('aria-current',n===step?'step':'false')});$('creatorModes').hidden=step!==1;sampleGallery.hidden=step>2;samplePlayer.pause();say('');if(!aiBusy)$('storyAiStatus').textContent='';updateSummary();save();if(step===4)void checkClaudeWorker()}
function voiceOptions(){state.voice=catalog.fill($('voice'),{value:catalog.has(state.voice)?state.voice:catalog.defaultVoice,language:$('voiceFilter').value});}
const clearVoiceSample=catalog.preview($('voicePreview'),$('voiceSample'),$('voiceStatus'),()=>({voice:state.voice,text:state.script}));

const sourceKey=t=>t.source||t.kind;
const TEMPLATE_PAGE_SIZE=18;
const modeCards=[...document.querySelectorAll('[data-creator-mode]')];
const sourceSelect=$('templateSource');
const matchesSource=(t,source)=>!source || (source==='scene-3d'?Boolean(t.scene3d):
  source==='claude-skills'?t.aiProvider==='Claude':source===sourceKey(t));
function syncModeCards(){
  for(const button of modeCards)button.setAttribute('aria-pressed',String(button.dataset.creatorMode===state.templateSource));
}
for(const button of modeCards)button.addEventListener('click',()=>{
  const value=button.dataset.creatorMode;
  state.templateSource=state.templateSource===value?'':value;
  if(currentTemplate()&&!matchesSource(currentTemplate(),state.templateSource))state.template_id='';
  sourceSelect.value=state.templateSource;
  syncModeCards();
  resetTemplatePage();
  updateSummary();save();
});
let templatePage=0;
const skillCollectionLabels={xilo:'QTB.AI · Phong cách 01',lemo:'QTB.AI · Phong cách 02',mg:'QTB.AI · Phong cách 03',dashi:'QTB.AI · Phong cách 04',huashu:'QTB.AI · Phong cách 05',wtt:'QTB.AI · Phong cách 06',shotcraft:'QTB.AI · Phong cách 07',anything:'QTB.AI · Phong cách 08','visual-arts':'QTB.AI · Nghệ thuật thị giác'};
const sourceName=t=>t.kind==='tramai'||t.kind==='skill'?'QTB.AI':({'paper-cut':'QTB.AI · Giấy cắt','external':'QTB.AI · Mẫu mở rộng'})[t.kind]||'QTB.AI';
const sourceLabel=t=>t.kind==='tramai'?'QTB.AI · Mẫu từ ảnh':t.kind==='skill'?(skillCollectionLabels[t.source]||'QTB.AI · Bộ phong cách'):sourceName(t);
const fold=value=>String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replaceAll('đ','d');
function featureSkillCollections(items){
 const firstBySource=new Map();
 for(const template of items){
   if(template.kind==='skill'&&!firstBySource.has(template.source)){
     firstBySource.set(template.source,template);
   }
 }
 const featured=[...firstBySource.values()];
 const featuredIds=new Set(featured.map(template=>template.id));
 return [...featured,...items.filter(template=>!featuredIds.has(template.id))];
}
function templateView(){
 const root=$('templates'),query=fold($('templateSearch').value).trim(),source=$('templateSource').value;
 const matches=templates.filter(t=>{
   const inSource=matchesSource(t,source);
   return inSource&&fold([t.name,sourceName(t),t.reference].join(' ')).includes(query);
 });
 const visible=source||query?matches:featureSkillCollections(matches);
 root.replaceChildren();
 $('templateNotice').hidden=visible.length>0;
 $('templateNotice').textContent=templates.length?'Chưa có mẫu khớp. Thử từ khóa khác hoặc chọn Tất cả bộ mẫu.':'Chưa có mẫu sẵn sàng.';
 const pageCount=Math.ceil(visible.length/TEMPLATE_PAGE_SIZE);
 templatePage=Math.min(templatePage,Math.max(0,pageCount-1));
 const start=templatePage*TEMPLATE_PAGE_SIZE;
 $('templatePager').hidden=pageCount<=1;
 $('templatesRange').textContent=(start+1)+'–'+Math.min(start+TEMPLATE_PAGE_SIZE,visible.length)+' / '+visible.length+' mẫu';
 $('templatesPrev').disabled=templatePage===0;
 $('templatesNext').disabled=templatePage>=pageCount-1;
 for(const t of visible.slice(start,start+TEMPLATE_PAGE_SIZE)){
   const button=document.createElement('button');button.type='button';
   button.className='template-card'+(t.kind==='skill'?' template-card--skill':'')+(state.template_id===t.id?' selected':'');
   button.setAttribute('aria-pressed',String(state.template_id===t.id));
   const preview=document.createElement('div');preview.className='template-preview';
   if(t.kind==='skill')preview.style.backgroundColor=t.colors?.[0]||'';
   if(t.preview){
     const isVideo=/\.(mp4|webm)(\?|$)/i.test(t.preview);
     const media=document.createElement(isVideo?'video':'img');
     if(isVideo){
       if(t.poster)media.poster=t.poster;
       media.muted=true;media.loop=true;media.playsInline=true;media.preload='none';
       const play=()=>{if(!media.getAttribute('src'))media.src=t.preview;media.play().catch(()=>{})};
       const stop=()=>{media.pause();if(media.readyState)media.currentTime=0};
       button.addEventListener('mouseenter',play);button.addEventListener('mouseleave',stop);
       button.addEventListener('focus',play);button.addEventListener('blur',stop);
       if(!t.poster)media.src=t.preview;
     }else{media.src=t.preview;media.alt='';media.loading='lazy';}
     preview.append(media);
   }else preview.textContent='Xem trước mẫu';
   const info=document.createElement('div');info.className='template-details';
   const name=document.createElement('strong');name.textContent=t.name;
   const meta=document.createElement('small');
   const need=t.kind==='character-25d'?'Nhân vật có sẵn':t.images==='required'||t.kind==='tramai'?'Cần ảnh':t.images==='none'?'Đồ họa chữ':'Ảnh tùy chọn';
   meta.textContent=t.kind==='external'?(t.price_coin==null?'Chưa có giá':t.price_coin+' Coin'):sourceName(t)+' · '+need+(t.scene3d?' · Dựng 3D':'');
   info.append(name,meta);button.append(preview,info);
   button.onclick=()=>{
     const selected=root.querySelector('.selected');
     if(selected){
       selected.classList.remove('selected');
       selected.setAttribute('aria-pressed','false');
       if(selected!==button)selected.querySelector('video')?.pause();
     }
     button.classList.add('selected');button.setAttribute('aria-pressed','true');
     $('paperJob').hidden=!['paper-cut','tramai','skill','character-25d'].includes(t.kind)||!state.exportId;
     if((t.visualArts||t.kind==='character-25d') && t.preview && !matchMedia('(prefers-reduced-motion: reduce)').matches){
       const video=button.querySelector('video');
       if(video){
         if(!video.getAttribute('src'))video.src=t.preview;
         video.play().catch(()=>{});
       }
     }
     state.template_id=t.id;updateSummary();save();
   };
   root.append(button);
 }
}
function resetTemplatePage(){templatePage=0;templateView()}
$('templateSearch').addEventListener('input',resetTemplatePage);
sourceSelect.addEventListener('change',()=>{
  state.templateSource=sourceSelect.value;
  if(currentTemplate()&&!matchesSource(currentTemplate(),state.templateSource))state.template_id='';
  syncModeCards();resetTemplatePage();updateSummary();save();
});
function turnTemplatePage(delta){
 templatePage+=delta;
 templateView();
 $('templates').querySelector('button')?.focus();
}
$('templatesPrev').onclick=()=>turnTemplatePage(-1);
$('templatesNext').onclick=()=>turnTemplatePage(1);
async function readSceneImage(file,tramai,keepPng=false) {
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024){
   throw Error('Chọn JPG, PNG hoặc WebP tối đa 12 MB.');
 }
 let bitmap;
 try {bitmap=await createImageBitmap(file)} catch {throw Error('Không đọc được ảnh '+file.name+'.')}
 const canvas=document.createElement('canvas');
 const transparency=keepPng&&file.type==='image/png';
 let pngUrl;
 try{
   const size=tramai?1080:720;
   for(const cap of (transparency?[size,560,360,240]:[size])){
     const scale=Math.min(1,cap/Math.max(bitmap.width,bitmap.height));
     canvas.width=Math.max(1,Math.round(bitmap.width*scale));
     canvas.height=Math.max(1,Math.round(bitmap.height*scale));
     const context=canvas.getContext('2d');
     if(transparency){
       context.drawImage(bitmap,0,0,canvas.width,canvas.height);
       const candidate=canvas.toDataURL('image/png');
       if(candidate.length>425000)continue;
       pngUrl=candidate;
     }
     context.globalCompositeOperation='destination-over';
     context.fillStyle=tramai?'#fff':'#e9d4a7';
     context.fillRect(0,0,canvas.width,canvas.height);
     context.globalCompositeOperation='source-over';
     if(!pngUrl)context.drawImage(bitmap,0,0,canvas.width,canvas.height);
     for(const quality of [.84,.72,.58]){
       const jpegUrl=canvas.toDataURL('image/jpeg',quality);
       if(jpegUrl.length<=425000)return {name:file.name,url:pngUrl||jpegUrl,jpegUrl};
     }
   }
 }finally{bitmap.close()}
 throw Error('Ảnh sau khi nén vượt 300 KB. Chọn ảnh nhỏ hơn.');
}
function artworkField(scene,index){
 const trama=timedByVoice();
 const block=document.createElement('div');block.className='creator-scene-art';
 const label=document.createElement('label'),input=document.createElement('input');
 input.type='file';input.id='paper-art-'+scene.id;input.accept='image/jpeg,image/png,image/webp';
 label.htmlFor=input.id;label.textContent=trama?'Ảnh cảnh '+(index+1)+(imageMode()==='optional'?' (tùy chọn)':''):'Ảnh giấy cắt cảnh '+(index+1)+' (tùy chọn)';
 const status=document.createElement('small');status.setAttribute('role','status');
 const preview=document.createElement('img');preview.alt='Ảnh cảnh '+(index+1);
 const remove=document.createElement('button');remove.type='button';remove.className='subtle';remove.textContent='Bỏ ảnh';
 const show=()=>{
   const image=sceneImages.get(scene.id);
   status.textContent=image?.name||(trama?'Chưa chọn ảnh.':'Dùng hình giấy có sẵn nếu bỏ trống.');
   preview.hidden=!image;
   if(image)preview.src=image.url;else preview.removeAttribute('src');
   remove.hidden=!image;
   updateSummary();
 };
 remove.onclick=()=>{sceneUploads.delete(scene.id);sceneImages.delete(scene.id);input.value='';show()};
 input.onchange=async()=>{
   const file=input.files[0];if(!file)return;
   const token=Symbol();sceneUploads.set(scene.id,token);
   status.textContent='Đang xử lý ảnh…';
   try{
     const image=await readSceneImage(file,trama,Boolean(currentTemplate()?.visualArts));
     if(sceneUploads.get(scene.id)!==token)return;
     sceneImages.set(scene.id,image);show();
   }catch(error){if(sceneUploads.get(scene.id)===token)status.textContent=error.message}
   finally{if(sceneUploads.get(scene.id)===token)sceneUploads.delete(scene.id);input.value=''}
 };
 block.append(label,input,preview,status,remove);show();return block;
}
const kimPreview='/images/creator-25d/kim.png';
function refreshCharacter(){
 const image=state.character?.image;
 const coat=state.character?.coat;
 const preview=$('creatorCharacterPreview');
 const source=image||kimPreview;
 if(preview.getAttribute('src')!==source)preview.src=source;
 preview.alt=image?'Ảnh nhân vật riêng':'Kim toàn thân';
 $('creatorCharacterName').textContent=image?'Nhân vật riêng':coat?'Kim · áo tùy chỉnh':'Kim mặc định';
 $('creatorCharacterCoat').value=coat||'#459893';
 $('resetCreatorCharacter').hidden=!state.character;
}
$('creatorCharacterCoat').oninput=event=>{
 state.character={coat:event.target.value};
 refreshCharacter();save();
};
$('resetCreatorCharacter').onclick=()=>{
 state.character=null;
 $('creatorCharacterStatus').textContent='Đã chọn Kim mặc định.';
 renderScenes();save();
};
$('creatorCharacterFile').onchange=async event=>{
 const input=event.target,file=input.files[0],status=$('creatorCharacterStatus');
 if(!file)return;
 try{
   if(file.type!=='image/png')throw Error('Chọn ảnh PNG có nền trong.');
   characterUpload=true;input.disabled=true;
   $('creatorCharacterCoat').disabled=true;
   $('resetCreatorCharacter').disabled=true;
   status.textContent='Đang xử lý ảnh nhân vật…';
   const image=await readSceneImage(file,true,true);
   if(!image.url.startsWith('data:image/png;'))throw Error('Ảnh vẫn quá lớn sau khi nén. Chọn ảnh PNG nhỏ hơn.');
   const preview=new Image();
   preview.src=image.url;
   await preview.decode();
   const canvas=document.createElement('canvas');
   const context=canvas.getContext('2d',{willReadFrequently:true});
   canvas.width=preview.naturalWidth;canvas.height=preview.naturalHeight;
   context.drawImage(preview,0,0);
   const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;
   let solid=false,transparent=false;
   for(let i=3;i<pixels.length;i+=4){
     solid ||= pixels[i]>160;
     transparent ||= pixels[i]<128;
     if(solid&&transparent)break;
   }
   if(!solid||!transparent)throw Error('Ảnh cần có cả nhân vật lẫn nền trong.');
   state.character={image:image.url};
   status.textContent='Đã chọn nhân vật riêng.';
   renderScenes();save();
 }catch(error){status.textContent=error.message}
 finally{characterUpload=false;input.disabled=false;input.value='';$('creatorCharacterCoat').disabled=false;$('resetCreatorCharacter').disabled=false}
};
function newScene(seconds=5){return {id:'scene-'+Date.now()+'-'+Math.random().toString(36).slice(2,9),text:'',seconds}}
$('creatorImageFiles').onchange=async event=>{
 const input=event.target,files=Array.from(input.files),status=$('creatorImageStatus');
 input.value='';
 if(!files.length||!batchImages())return;
 if(files.length>MAX_TRAMAI_IMAGES){status.textContent='Chọn tối đa 25 ảnh một lần.';return}
 if(sceneUploads.size||bulkUpload){status.textContent='Chờ đợt ảnh hiện tại xử lý xong.';return}
 bulkUpload=true;
 input.disabled=true;
 const scenes=state.scenes.slice();
 const templateId=state.template_id;
 try{
   const images=[];
   for(const [index,file] of files.entries()){
     status.textContent='Đang xử lý ảnh '+(index+1)+' / '+files.length+'…';
     images.push(await readSceneImage(file,true,Boolean(currentTemplate()?.visualArts)));
   }
   if(state.template_id!==templateId||state.scenes.length!==scenes.length||scenes.some((scene,index)=>state.scenes[index]!==scene)){
     throw Error('Storyboard đã đổi. Chọn lại ảnh để giữ đúng thứ tự.');
   }
   for(const [index,image] of images.entries()){
     const scene=state.scenes[index]||newScene(1);
     if(index>=state.scenes.length)state.scenes.push(scene);
     sceneUploads.delete(scene.id);
     sceneImages.set(scene.id,image);
   }
   renderScenes();
   save();
   status.textContent='Đã gán '+images.length+' ảnh từ cảnh 1. Kiểm tra ảnh và lời đọc của từng cảnh.';
 }catch(error){status.textContent=error.message}
 finally{input.disabled=false;bulkUpload=false}
};
function renderScenes(){
 const root=$('scenes');root.replaceChildren();
 const canUseImages=canExport(),trama=timedByVoice(),useSceneImages=batchImages();
 state.scenes.forEach((scene,index)=>{
   const row=document.createElement('div');row.className='scene';
   const head=document.createElement('div');head.className='scene-head';
   const title=document.createElement('strong');title.textContent='Cảnh '+(index+1);
   const remove=document.createElement('button');remove.type='button';remove.className='subtle';remove.textContent='Xóa';
   remove.onclick=()=>{sceneImages.delete(scene.id);sceneUploads.delete(scene.id);state.scenes.splice(index,1);renderScenes();save()};
   const actions=document.createElement('div');actions.className='creator-scene-order';
   for(const [delta,label] of [[-1,'Lên'],[1,'Xuống']]){
     const move=document.createElement('button');move.type='button';move.className='subtle';
     move.textContent=label;move.setAttribute('aria-label','Chuyển cảnh '+(index+1)+' '+label.toLowerCase());
     const target=index+delta;
     move.disabled=target<0||target>=state.scenes.length;
     move.onclick=()=>{
       if(bulkUpload||sceneUploads.size){say('Chờ xử lý ảnh xong trước khi đổi thứ tự.');return}
       state.scenes.splice(index,1);state.scenes.splice(target,0,scene);
       renderScenes();save();
       root.children[target]?.querySelector('textarea')?.focus({preventScroll:true});
     };
     actions.append(move);
   }
   actions.append(remove);
   head.append(title,actions);
   const area=document.createElement('textarea');area.value=scene.text;
   area.setAttribute('aria-label','Lời đọc cảnh '+(index+1));
   if(isCharacter()&&!state.character?.image)area.placeholder='Dẫn: Kim nhìn viên đá.\nKim: Nó đang phát sáng!';
   else if(trama)area.placeholder='Nhập lời đọc mô tả ảnh cảnh này…';
   area.oninput=()=>{scene.text=area.value;save()};
   const controls=document.createElement('div');controls.className='scene-controls';
   const label=document.createElement('label');label.textContent=trama?'Giây khi tắt lời đọc':'Thời lượng (giây)';
   const seconds=document.createElement('input');seconds.type='number';seconds.id='scene-seconds-'+scene.id;
   label.htmlFor=seconds.id;
   seconds.min=trama?'0.8':canUseImages?'1':'0.5';
   seconds.max=canUseImages?'180':'600';seconds.step='any';seconds.value=scene.seconds;
   seconds.onchange=()=>{scene.seconds=Number(seconds.value);updateSummary();save()};
   controls.append(label,seconds);
   if(currentTemplate()?.aiProvider){
     const rewrite=document.createElement('button');
     rewrite.type='button';rewrite.className='subtle';rewrite.textContent='Viết lại cảnh này';rewrite.dataset.sceneRewrite='';
     rewrite.disabled=aiBusy||previewOnly;
     rewrite.onclick=async()=>{
       const result=await runStoryboardAi('rewrite',scene.text,{sceneSeconds:scene.seconds});
       if(!result)return;
       scene.text=result.text;
       root.children[state.scenes.indexOf(scene)].querySelector('textarea').value=result.text;
       save();
     };
     controls.append(rewrite);
   }
   row.append(head);
   if(useSceneImages)row.append(artworkField(scene,index));
   if(isCharacter()){
     const actionField=document.createElement('div');actionField.className='creator-action-field';
     const actionLabel=document.createElement('label');actionLabel.textContent='Hành động nhân vật';
     const actionSelect=document.createElement('select');actionSelect.id='scene-action-'+scene.id;
     actionLabel.htmlFor=actionSelect.id;
     for(const option of currentTemplate().actions||[])actionSelect.add(new Option(option.label,option.id));
     actionSelect.value=scene.action||'auto';
     actionSelect.onchange=()=>{scene.action=actionSelect.value;save()};
     actionField.append(actionLabel,actionSelect);row.append(actionField);
   }
   row.append(area,controls);
   if(canUseImages&&!trama)row.append(artworkField(scene,index));
   root.append(row);
 });
 updateSummary();
}
function setStoryboardAiBusy(busy){
 aiBusy=busy;
 $('aiWrite').disabled=busy;
 $('aiWrite').setAttribute('aria-busy',String(busy));
 document.querySelectorAll('[data-scene-rewrite]').forEach(button=>{button.disabled=busy||previewOnly});
}
async function runStoryboardAi(action,text,options={}){
 const template=currentTemplate();
 await accessReady;
 if(!requireEditor()||aiBusy||!template?.aiProvider)return null;
 const status=$('storyAiStatus');
 if(text.trim().length<2){status.textContent='Nhập nội dung trước khi dùng AI.';return null}
 if(bulkUpload||sceneUploads.size){status.textContent='Chờ ảnh xử lý xong rồi thử lại.';return null}
 const {template_id,duration,orientation,language}=state;
 const initialDraft=JSON.stringify(story());
 const initialScript=state.script;
 const initialImages=[...sceneImages].map(([id,image])=>({id,image}));
 const unchanged=()=>state.step===3&&state.script===initialScript&&JSON.stringify(story())===initialDraft&&
   !bulkUpload&&!sceneUploads.size&&sceneImages.size===initialImages.length&&initialImages.every(({id,image})=>sceneImages.get(id)===image);
 setStoryboardAiBusy(true);
 status.textContent='Đang gửi nội dung tới '+template.aiProvider+'…';
 try{
   const payload={action,text,template_id,duration,orientation,language,...options};
   const quoted=await fetch('/api/creator/storyboard-ai/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   const quote=await quoted.json();
   if(!quoted.ok||!quote.success)throw Error(quote.error||'Không lấy được báo giá AI.');
   if(quote.maxCoins&&!window.confirm(`Dùng ${quote.provider} (${quote.model}) lập storyboard? Tối đa ${quote.maxCoins} Coin; hệ thống trừ theo mức dùng API thực tế.`))return null;
   const response=await fetch('/api/creator/storyboard-ai',{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({...payload,acceptedCoins:quote.maxCoins})});
   const result=await response.json();
   if(!response.ok||!result.success)throw Error(result.error||'Không thể dùng AI.');
   if(!unchanged()){
     status.textContent=state.step===3?'Storyboard đã thay đổi. Bấm lại để AI dùng bản hiện tại.':'';
     return null;
   }
     status.textContent=action==='plan'?result.provider+' đã lập '+result.scenes.length+' cảnh · '+(result.coinCost||0)+' Coin. Kiểm tra lời đọc và ảnh trước khi xuất.':
     result.provider+' đã viết lại cảnh · '+(result.coinCost||0)+' Coin.';
   return result;
 }catch(error){
   status.textContent=state.step===3&&state.template_id===template_id?error.message:'';
   return null;
 }finally{setStoryboardAiBusy(false)}
}
$('aiWrite').onclick=async()=>{
 const withImages=state.scenes.some(scene=>sceneImages.has(scene.id));
 const result=await runStoryboardAi('plan',state.script,withImages?{sceneCount:state.scenes.length}:{});
 if(!result)return;
 const previous=state.scenes;
 state.scenes=result.scenes.map((scene,index)=>({id:previous[index]?.id||newScene().id,...scene,
   ...(isCharacter()&&previous[index]?.action?{action:previous[index].action}:{})}));
 renderScenes();
 save();
};
function syncDraftFields(){
 state.paperFps=state.paperFps===24?24:30;
 for(const name of ['script','duration','orientation','language'])$(name).value=state[name];
 $('characters').textContent=state.script.length.toLocaleString('vi-VN')+' / 50.000 ký tự';
 voiceOptions();
}
$('script').oninput=e=>{state.script=e.target.value;$('characters').textContent=state.script.length.toLocaleString('vi-VN')+' / 50.000 ký tự';save()};for(let id of ['duration','orientation','language'])$(id).onchange=e=>{state[id]=id==='duration'?Number(e.target.value):e.target.value;
 if(id==='duration'&&state.scenes.length&&canExport()){
  const minimum=timedByVoice()?80:100;
  const weight=scene=>Math.max(minimum/100,Number(scene.seconds)||1);
  const total=state.scenes.reduce((sum,scene)=>sum+weight(scene),0);
  const room=state.duration*100-state.scenes.length*minimum;
  if(room>=0){
   let elapsed=0,previous=0;
   state.scenes.forEach((scene,index)=>{
    elapsed+=weight(scene);
    const boundary=index===state.scenes.length-1?room:Math.round(room*elapsed/total);
    scene.seconds=(minimum+boundary-previous)/100;
    previous=boundary;
   });
  }
 }
 updateSummary();save()};$('voiceFilter').onchange=()=>{clearVoiceSample();voiceOptions();save()};$('voice').onchange=e=>{clearVoiceSample();state.voice=e.target.value;save()};
$('toTemplates').onclick=async()=>{await accessReady;if(!state.script.trim()){say('Hãy nhập kịch bản hoặc chủ đề.');return}show(2)};$('toScenes').onclick=async()=>{if(!currentTemplate()){say('Hãy chọn một template.');return}if(!state.scenes.length){$('toScenes').disabled=true;try{await accessReady;
if(previewOnly){
 const lines=state.script.split(/(?<=[.!?])\s+|\n+/u).map(line=>line.trim()).filter(Boolean).slice(0,12);
 state.scenes=lines.map((text,index)=>({id:'scene-'+(index+1),text,seconds:Number((state.duration/lines.length).toFixed(2))}));
}else{const r=await fetch('/api/creator/storyboard',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({script:state.script,template_id:state.template_id,duration:state.duration,orientation:state.orientation,language:state.language,voice:state.voice})}),d=await r.json();if(!r.ok||!d.success)throw Error(d.error||'Không tạo được storyboard.');state.scenes=d.storyboard.scenes}}catch(e){say(e.message);return}finally{$('toScenes').disabled=false}}renderScenes();show(3)};$('toExport').onclick=()=>{if(characterUpload||bulkUpload||sceneUploads.size){say('Chờ ảnh xử lý xong.');return}if(!state.scenes.length||state.scenes.some(s=>!s.text.trim()||!Number.isFinite(Number(s.seconds))||Number(s.seconds)<=0)){say('Hãy nhập nội dung và thời lượng hợp lệ cho từng cảnh.');return}show(4)};$('addScene').onclick=()=>{if(currentTemplate()?.kind==='paper-cut'&&state.scenes.length>=12){say('Mẫu giấy cắt hỗ trợ tối đa 12 cảnh.');return}if(timedByVoice()&&state.scenes.length>=MAX_TRAMAI_IMAGES){say('Storyboard hỗ trợ tối đa 25 cảnh, mỗi cảnh một ảnh.');return}state.scenes.push(newScene());renderScenes();save()};document.querySelectorAll('[data-back]').forEach(b=>b.onclick=()=>show(Number(b.dataset.back)));document.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{let n=Number(b.dataset.step);if(n<=state.step)show(n)});$('summaryButton').onclick=()=>{if(state.step<4){say('Hoàn thành bước hiện tại để tiếp tục.');return} const agent=$('exportWithClaude'); (agent.disabled?$('exportButton'):agent).focus()};syncModeCards();show(1);
async function projectSave(){const payload={storyboard:story()};if(state.projectId){payload.id=state.projectId;payload.revision=state.revision}const r=await fetch('/api/creator/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}),d=await r.json();if(!r.ok||!d.success)throw Error(d.error||'Không lưu được dự án.');state.projectId=d.project.id;state.revision=d.project.revision;save();return d.project}
async function paperRequest(route,body){
 const response=await fetch('/api/creator/jobs'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await response.json();
 if(!response.ok||!data.success)throw Error(data.error||'Chưa thể xuất video.');
 return data;
}
const paperStages={render:'Đang dựng video QTB.AI…',agent:'Bộ dựng nâng cao QTB.AI đang tạo video…',voice:'Đang tạo lời đọc…',mix:'Đang ghép lời đọc theo mốc chuyển cảnh…',done:'Video đã sẵn sàng.',failed:'Xuất video thất bại.',cancelled:'Đã hủy xuất video.'};
function watchExport(id){
 exportWatch?.stop();exportBusy=true;updateSummary();
 $('paperJob').hidden=false;$('paperResult').hidden=true;$('cancelPaper').disabled=false;
 exportWatch=window.QTBJobWatch.create({
  url:'/api/creator/jobs/'+encodeURIComponent(id),
  timers:{set:(fn,ms)=>window.setTimeout(fn,ms),clear:timer=>window.clearTimeout(timer)},
  onState(status,job){
   if(status==='unavailable'){
     exportBusy=false;state.exportId=null;save();updateSummary();
     $('paperStage').textContent='Không tìm được lượt xuất này.';
     $('cancelPaper').disabled=true;exportWatch?.stop();return;
   }
   $('paperStage').textContent=job.stage==='render'&&job.engine==='character-25d'?'Đang dựng từng khung hình 2.5D…':paperStages[job.stage]||'Đang kết nối lại…';
   $('paperProgress').value=Number(job.progress)||0;
  },
  onTerminal(status,job){
   exportBusy=false;updateSummary();$('cancelPaper').disabled=true;
   if(status==='done'&&job.url==='/api/creator/jobs/'+id+'/video'){
    $('paperVideo').src=job.url;$('paperDownload').href=job.url+'?download=1';
    $('paperDownload').download=job.engine==='claude-agent'?'qtb-ai-nang-cao.mp4':job.engine==='character-25d'?'qtb-hoat-hinh-25d.mp4':isSkill()?'qtb-creator.mp4':isTramai()?'qtb-ai-tu-anh.mp4':'qtb-paper-cut.mp4';
    $('paperResult').hidden=false;
   }else {state.exportId=null;save();$('paperStage').textContent=job.error||paperStages[status]||'Chưa xuất được MP4.'}
  },
 });
}
$('paperFps').onchange=()=>{state.paperFps=Number($('paperFps').value);save();updateSummary()};
$('paperVoice').onchange=()=>{state.paperVoice=$('paperVoice').checked;save();updateSummary()};
async function exportVideo(useAgent){
 await accessReady;
 if(!requireEditor()||exportBusy||!canExport())return;
 if(useAgent&&(!agentAvailability?.ready||agentAvailability.id!==state.template_id))return;
 if(characterUpload||bulkUpload||sceneUploads.size){say('Chờ ảnh xử lý xong rồi xuất video.');return}
 if(timedByVoice()){
   if(isTramai()&&state.orientation!=='9:16'){say('Mẫu QTB.AI từ ảnh dùng khổ dọc 9:16. Đổi khổ video ở bước 1.');return}
   const missing=imageMode()==='required'?state.scenes.findIndex(scene=>!sceneImages.has(scene.id)):-1;
   if(missing!==-1){show(3);say('Chọn ảnh cho cảnh '+(missing+1)+' để xuất video.');return}
   if(state.scenes.length>MAX_TRAMAI_IMAGES){show(3);say('Giảm storyboard xuống tối đa 25 cảnh để xuất video.');return}
 }
 exportBusy=true;updateSummary();say('Đang kiểm tra storyboard…');
 let started=false;
 try{
  const project=await projectSave();
  const body={projectId:project.id,revision:project.revision,withVoice:state.paperVoice,fps:state.paperFps,
    ...(useAgent?{engine:'claude-agent'}:{})};
  const quote=await paperRequest('/quote',body);
  if(quote.coins&&!window.confirm(`Xuất video QTB.AI?${quote.voiceCoins?` Giọng đọc: ${quote.voiceCoins} Coin.`:''}${quote.agentCapCoins?` Dựng nâng cao: tối đa ${quote.agentCapCoins} Coin, tính theo mức dùng thực tế.`:''} Tổng Coin tối đa: ${quote.coins}.`)){say('');return}
  if(quote.chars&&!quote.coins&&!window.confirm('Tạo lời đọc bằng API ElevenLabs của máy chủ?')){say('');return}
  const images=Object.fromEntries(project.storyboard.scenes.filter(scene=>imageMode()!=='none'&&sceneImages.has(scene.id)).map(scene=>[scene.id,currentTemplate()?.visualArts?sceneImages.get(scene.id).url:(sceneImages.get(scene.id).jpegUrl||sceneImages.get(scene.id).url)]));
  const {job}=await paperRequest('',{...body,images,acceptedCoins:quote.coins});
  started=true;state.exportId=job.id;save();say('');watchExport(job.id);
 }catch(error){say(error.message)}
 finally{if(!started){exportBusy=false;updateSummary()}}
}
$('exportButton').onclick=()=>exportVideo(false);
$('exportWithClaude').onclick=()=>exportVideo(true);
$('cancelPaper').onclick=async()=>{
 if(!state.exportId)return;
 $('cancelPaper').disabled=true;
 try{await paperRequest('/'+encodeURIComponent(state.exportId)+'/cancel',{});exportWatch?.retry()}
 catch(error){$('cancelPaper').disabled=false;say(error.message)}
};
$('tramaiRender').onclick=async()=>{const t=currentTemplate(),file=$('tramaiSource').files[0];if(!t||t.kind!=='tramai'){say('Hãy chọn mẫu QTB.AI từ ảnh.');return}if(!file){$('tramaiStatus').textContent='Chọn ảnh hoặc video để dựng thử.';return}if(state.orientation!=='9:16'){$('tramaiStatus').textContent='Mẫu QTB.AI từ ảnh dùng khung dọc 9:16. Hãy đổi khung video ở bước 1.';return}const form=new FormData();form.append('sourceVideo',file);form.append('templateId',t.id);form.append('voice',state.voice);form.append('narration',state.scenes[0]?.text||state.script);form.append('duration',String(Math.min(15,Number(state.duration)||15)));form.append('templateData',JSON.stringify({headline:state.scenes[0]?.text||state.script,body:state.scenes.map(x=>x.text).join(' ')}));$('tramaiRender').disabled=true;$('tramaiResult').hidden=true;$('tramaiStatus').textContent='Đang tải tệp và dựng bản thử. Việc này có thể mất vài phút…';try{const r=await window.QTBJobWatch.upload('/api/video60/render-template-test',form,p=>{$('tramaiStatus').textContent=p<100?'Đang tải tệp: '+p+'%':'Đã tải xong · đang dựng video…'});const d=await r.json();if(!r.ok||!d.success)throw Error(d.error||'Không dựng được bản thử.');$('tramaiVideo').src=d.url;$('tramaiDownload').href=d.url;$('tramaiDownload').download=d.name||'qtb-ai-mau-anh.mp4';$('tramaiResult').hidden=false;$('tramaiStatus').textContent='Đã dựng xong bản thử '+d.duration+' giây.'}catch(e){$('tramaiStatus').textContent=e.message||'Không dựng được bản thử.'}finally{$('tramaiRender').disabled=false}};
$('saveCreatorProject').onclick=async()=>{
 const button=$('saveCreatorProject');
 try{
   await accessReady;
   if(!requireEditor()||characterUpload)return;
   button.disabled=true;
   const project=await projectSave();
   history.replaceState({},'',location.pathname+'?project='+encodeURIComponent(project.id));
   say('Đã lưu storyboard.');
 }catch(error){say(error.message)}
 finally{button.disabled=previewOnly}
};
const returned=urlParams.get('project');
const restoreProject=accessReady.then(()=>{
 if(previewOnly||!returned||!/^[a-f0-9]{24}$/.test(returned))return;
 return fetch('/api/creator/projects/'+encodeURIComponent(returned),{cache:'no-store'}).then(async response=>{
   const data=await response.json();
   if(!response.ok||!data.success)throw Error(data.error||'Không mở được dự án.');
   const project=data.project,b=project.storyboard;
   const exportId=state.projectId===project.id?state.exportId:null;
   Object.assign(state,b,{character:b.character||null,projectId:project.id,revision:project.revision,exportId,script:b.scenes.map(scene=>scene.text).join('\n')});
   $('voiceFilter').value='';syncDraftFields();show(3);
 }).catch(error=>say(error.message));
});
fetch('/api/templates',{cache:'no-store'}).then(async response=>{
 const data=await response.json();if(!response.ok||!data.success)throw Error();
 await restoreProject;
 templates=Array.isArray(data.templates)?data.templates:[];
 $('templateSource').add(new Option('Bộ phong cách QTB.AI','claude-skills'));
 for(const [value,name] of new Map(templates.map(t=>[sourceKey(t),sourceLabel(t)]))){
   if(![...sourceSelect.options].some(option=>option.value===value))sourceSelect.add(new Option(name,value));
 }
 const selected=currentTemplate();
 if(selected && (returned||!state.templateSource))state.templateSource=selected.aiProvider==='Claude'?'claude-skills':sourceKey(selected);
 sourceSelect.value=[...sourceSelect.options].some(option=>option.value===state.templateSource)?state.templateSource:'';
 syncModeCards();
 $('templateNotice').hidden=templates.length>0;
 if(!templates.length)$('templateNotice').textContent='Chưa có template sẵn sàng.';
 templateView();updateSummary();
 if(state.step===3)renderScenes();
 if(!previewOnly&&state.exportId&&/^[a-f0-9]{24}$/.test(state.exportId)&&canExport()){
  show(4);watchExport(state.exportId);
 }
}).catch(()=>{$('templateNotice').hidden=false;$('templateNotice').textContent='Không tải được danh sách template. Tải lại trang để thử lại.'});
})();
