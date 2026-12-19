(()=>{'use strict';
const $=id=>document.getElementById(id),video=$('tcVideo'),speech=$('tcNarration');
const catalog=window.QTBVoiceCatalog;
catalog.fill($('tcVoice'));
let nextId=0,background=null,shots=[],time=0,playing=false,frame=0,started=0,busy=false,session=null,currentAudio=-1,activeTarget='#tcBackground',backgroundBusy=false;
function changed(){window.dispatchEvent(new CustomEvent('qtb:threads-edit'))}
const requests=new Set(),makeScene=()=>({id:++nextId,file:null,url:'',text:'',voice:'',warning:'',seconds:6,voiceUrl:'',expanded:false});
const total=()=>shots.reduce((sum,s)=>sum+s.seconds,0),stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const sampleAudio=$('tcVoiceSample'), sampleButton=$('tcVoicePreview'), sampleSeek=$('tcVoiceSeek');
let samplePhase='idle';
function syncSamplePlayer(){
 const loading=samplePhase==='loading';
 const ready=samplePhase==='ready';
 const samplePlaying=ready&&!sampleAudio.paused&&!sampleAudio.ended;
 const hasDuration=ready&&Number.isFinite(sampleAudio.duration)&&sampleAudio.duration>0;
 sampleButton.dataset.previewState=loading?'loading':samplePlaying?'playing':'idle';
 sampleButton.disabled=busy||backgroundBusy||loading;
 $('tcVoicePreviewLabel').textContent=loading?'Đang tạo…':samplePlaying?'Tạm dừng':!ready?'Nghe thử':sampleAudio.ended?'Phát lại':sampleAudio.currentTime>0?'Tiếp tục':'Phát mẫu';
 $('tcVoiceTimeline').hidden=!hasDuration;
 sampleSeek.disabled=busy||backgroundBusy||!hasDuration;
 if(hasDuration){
   sampleSeek.max=sampleAudio.duration;
   sampleSeek.value=sampleAudio.currentTime;
   $('tcVoiceClock').textContent=stamp(sampleAudio.currentTime)+' / '+stamp(sampleAudio.duration);
 }
}
const clearVoiceSample=catalog.preview(sampleButton,sampleAudio,$('tcVoiceStatus'),()=>({
 voice:$('tcVoice').value,text:shots.find(scene=>scene.text.trim())?.text||'',
}),{reuse:true,onState(state){samplePhase=state;syncSamplePlayer()}});
for(const event of ['pause','ended','durationchange','timeupdate','seeked'])sampleAudio.addEventListener(event,syncSamplePlayer);
sampleAudio.addEventListener('play',()=>{pause(sampleAudio);syncSamplePlayer()});
sampleAudio.addEventListener('error',()=>{
 if(samplePhase!=='ready')return;
 clearVoiceSample();
 $('tcVoiceStatus').textContent='Không phát được mẫu giọng. Bấm Nghe thử để tạo lại.';
});
sampleSeek.addEventListener('input',()=>{if(samplePhase==='ready'&&Number.isFinite(sampleAudio.duration))sampleAudio.currentTime=Number(sampleSeek.value)});
$('tcVoiceSection').addEventListener('toggle',()=>{if(!$('tcVoiceSection').open)clearVoiceSample()});
const steps=['tcSources','tcImageSection','tcVoiceSection','tcExportSection'];
let wizardStep=0,voiceStepOpened=false;
const running=new Set(['reading','voicing','uploading','audio','rendering']);
function report(stage,title,{detail='',target=activeTarget,current,total:limit}={}){
 const card=$('tcWork'),bar=$('tcWorkProgress');card.dataset.stage=stage;card.dataset.busy=String(running.has(stage));
 if($('tcWorkTitle').textContent!==title)$('tcWorkTitle').textContent=title;
 $('tcWorkDetail').textContent=detail||title;$('tcWorkLink').href=target;
 $('tcWorkLink').textContent=stage==='done'?'Xem kết quả':stage==='error'?'Kiểm tra':target==='#tcBackground'?'Chọn clip nền':target==='#tcShots'?'Thêm ảnh':'Xem bước';
 bar.hidden=!running.has(stage);bar.setAttribute('aria-label',stage==='uploading'?'Tiến độ gửi tệp':stage==='voicing'?'Số giọng đã tạo':stage==='reading'?'Số ảnh đã nhận chữ':'Tiến độ ghép video');
 if(Number.isFinite(current)&&Number.isFinite(limit)&&limit>0)bar.value=Math.max(0,Math.min(stage==='uploading'?100:99,100*current/limit));else bar.removeAttribute('value');
 const status=stage==='done'?'done':stage==='error'?'failed':stage==='uploading'?'uploading':running.has(stage)?'running':'idle';
 window.dispatchEvent(new CustomEvent('qtb:job-state',{detail:{source:'threads',kind:'threads',status,stage,message:title}}));
}
function status(text,error=false){$('tcStatus').textContent=text;$('tcStatus').dataset.error=String(error)}
function readyText(){return shots.length&&shots.every(s=>s.file&&s.text.trim())}
function updateControls(){
 document.querySelectorAll('.tc-form input,.tc-form button,.tc-form textarea,.tc-form select,.tc-preview-panel button').forEach(n=>n.disabled=(busy||backgroundBusy));
 $('tcAddScene').disabled=(busy||backgroundBusy)||shots.length>=10;$('tcReadAll').disabled=(busy||backgroundBusy)||!shots.length||shots.some(s=>!s.file);
 $('tcReadAll').hidden=!shots.some(s=>s.file&&!s.text.trim());
 $('tcReadHint').hidden=Boolean(readyText());
 $('tcMakeVoice').disabled=(busy||backgroundBusy)||!readyText();$('tcExport').disabled=(busy||backgroundBusy)||!background||!session||!readyText();
 $('tcPlay').disabled=(busy||backgroundBusy)||!background||!shots.length||shots.some(s=>!s.file);$('tcCount').textContent=shots.filter(s=>s.file).length+'/10 ảnh';
 syncSamplePlayer();
}
function syncWizard(){
 if(!readyText())voiceStepOpened=false;
 const step=!background?1:!readyText()?2:session?4:voiceStepOpened?3:2;
 if(step!==wizardStep){
  const previous=$(steps[wizardStep-1]),focus=previous?.contains(document.activeElement);
  wizardStep=step;
  steps.forEach((id,index)=>{
    const card=$(id);
    card.hidden=index>=step;
    card.open=index===step-1;
  });
  $('tcWorkToggle').textContent='Qubi · '+step+'/4';
  if(focus)$(steps[step-1]).querySelector('summary').focus({preventScroll:true});
 }
 $('tcPreviewPanel').hidden=step===1;
 $('tcContinueVoice').hidden=step!==2||!readyText();
 return step;
}
function nextStep(){
 const step=syncWizard();
 if(step===1){report('idle','Chọn clip nền để bắt đầu',{target:'#tcBackground',detail:'Chọn clip nền, sau đó thêm ảnh theo thứ tự xuất hiện.'});return}
 if(step===2){
  if(!shots.length){report('idle','Thêm ảnh cho các cảnh',{target:'#tcShots'});return}
  const empty=shots.find(s=>!s.file);
  if(empty){report('idle','Chọn ảnh cho cảnh còn trống',{target:'#tcShotFile-'+empty.id});return}
  if(!readyText()){report('idle','Điền lời đọc cho từng cảnh',{target:'#tcReadAll',detail:'Bấm Nhận chữ phần còn thiếu hoặc nhập lời đọc trong từng cảnh.'});return}
  report('ready','Kiểm tra lời đọc rồi tiếp tục',{target:'#tcContinueVoice'});return;
 }
 if(step===3){report('ready','Chọn và tạo giọng đọc',{target:'#tcMakeVoice'});return}
 if(!$('tcResult').hidden){report('done','Video đã sẵn sàng tải',{target:'#tcResult'});return}
 report('ready','Sẵn sàng xuất '+total().toFixed(1)+' giây',{target:'#tcExport',detail:'Ảnh đổi cảnh theo thời lượng giọng đọc đã tạo.'});
}
$('tcContinueVoice').onclick=()=>{
 if(!background||!readyText())return;
 voiceStepOpened=true;nextStep();
};
function pause(except=null){
 playing=false;cancelAnimationFrame(frame);video.pause();speech.pause();
 if(except!==sampleAudio){if(samplePhase==='loading')clearVoiceSample();else sampleAudio.pause()}
 document.querySelectorAll('.tc-scene audio').forEach(audio=>{if(audio!==except)audio.pause()});
 $('tcPlay').textContent='Phát thử';
}
function clearVoices(){session=null;shots.forEach(s=>{s.voiceUrl='';s.seconds=6});document.querySelectorAll('.tc-scene audio,.tc-duration').forEach(a=>{a.pause?.();a.remove()});speech.removeAttribute('src');currentAudio=-1;document.querySelectorAll('.tc-scene-info strong').forEach((n,i)=>n.textContent='Cảnh '+(i+1))}
function invalidate(voice=true){changed();pause();if(voice)clearVoices();$('tcResult').hidden=true;status('');draw()}
function sceneAt(t){let start=0;for(let index=0;index<shots.length;index++){const s=shots[index];if(t<start+s.seconds)return {s,index,start};start+=s.seconds}return null}
function draw(){
 const item=sceneAt(time),image=$('tcOverlay');image.hidden=!item?.s.url;if(item?.s.url&&image.getAttribute('src')!==item.s.url)image.src=item.s.url;
 image.style.width=$('tcWidth').value+'%';image.style.top=$('tcTop').value+'%';
 const clock=stamp(time)+' / '+stamp(total());if($('tcTime').textContent!==clock)$('tcTime').textContent=clock;
 $('tcTotal').textContent=session?total().toFixed(1)+' giây':shots.length+' cảnh · chưa tạo giọng';
 $('tcWidthValue').textContent=$('tcWidth').value+'%';$('tcTopValue').textContent=$('tcTop').value+'%';
 $('tcVoiceState').textContent=session?'Giọng đã sẵn sàng. Mở từng cảnh để nghe thử.':'Có thể chọn giọng riêng khi mở từng cảnh.';
}
function syncSpeech(force=false){const item=sceneAt(time);if(!session||!item?.s.voiceUrl)return;if(currentAudio!==item.index||force){currentAudio=item.index;speech.src=item.s.voiceUrl;const offset=Math.max(0,time-item.start);speech.onloadedmetadata=()=>{speech.currentTime=Math.min(offset,speech.duration||offset)};speech.load();if(playing)return speech.play().catch(()=>{pause();status('Không phát được giọng đọc. Thử nghe riêng trong từng cảnh.',true)})}}
function tick(now){if(!playing)return;time=Math.min(total()-.001,(now-started)/1000);draw();syncSpeech();if(now-started>=total()*1000){pause();return}frame=requestAnimationFrame(tick)}
function seek(t){time=Math.max(0,Math.min(total()-.001,t))||0;if(Number.isFinite(video.duration)&&video.duration>0)video.currentTime=time%video.duration;currentAudio=-1;draw()}
function filled(){if(!shots.length||shots.some(s=>!s.file))throw Error('Chọn ảnh cho từng cảnh hoặc xóa cảnh trống.');return shots}
function hasTexts(){filled();for(let i=0;i<shots.length;i++){if(!shots[i].text.trim())throw Error('Cảnh '+(i+1)+' chưa có lời đọc. Mở cảnh để nhập hoặc nhận chữ từ ảnh.');if(shots[i].text.length>4000)throw Error('Lời đọc một cảnh tối đa 4.000 ký tự.')}}
async function task(target,fn){if(busy||backgroundBusy)return;busy=true;activeTarget=target;pause();updateControls();try{await fn()}catch(e){status(e.message||'Thao tác chưa hoàn tất.',true);report('error',e.message||'Chưa hoàn tất được tác vụ.',{target})}finally{busy=false;renderList();updateControls();draw();changed()}}
function jsonRequest(url,body,onProgress){return new Promise((resolve,reject)=>{
 const xhr=new XMLHttpRequest(),streaming=!!onProgress;let consumed=0,pending='',result=null,streamError='';requests.add(xhr);
 xhr.open('POST',url+(streaming?'?stream=1':''));
 if(!(body instanceof FormData))xhr.setRequestHeader('Content-Type','application/json');
 function consume(final=false){if(!streaming||!/application\/x-ndjson/.test(xhr.getResponseHeader('Content-Type')||''))return;pending+=xhr.responseText.slice(consumed);consumed=xhr.responseText.length;const lines=pending.split('\n');pending=lines.pop();if(final&&pending.trim()){lines.push(pending);pending=''}for(const line of lines){if(!line.trim())continue;let packet;try{packet=JSON.parse(line)}catch{streamError='Máy chủ trả tiến độ không hợp lệ.';continue}if(packet.type==='progress')onProgress(packet);else if(packet.type==='result')result=packet.data;else if(packet.type==='error')streamError=packet.error||'Máy chủ chưa hoàn tất tác vụ.'}}
 xhr.onprogress=()=>consume();
 if(streaming)xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress({stage:'upload',current:e.loaded,total:e.total})};
 xhr.onload=()=>{requests.delete(xhr);consume(true);let data=result;try{if(!data&&!/application\/x-ndjson/.test(xhr.getResponseHeader('Content-Type')||''))data=JSON.parse(xhr.responseText)}catch{}if(xhr.status<200||xhr.status>=300||streamError||!data?.success){reject(Error(streamError||data?.error||'Chưa nhận được kết quả hoàn tất từ máy chủ.'));return}resolve(data)};
 xhr.onerror=()=>{requests.delete(xhr);reject(Error('Mất kết nối với máy chủ. Giữ nguyên ảnh và lời đọc, kiểm tra mạng rồi thử lại.'))};
 xhr.onabort=()=>{requests.delete(xhr);reject(Error('Kết nối tác vụ đã dừng. Chưa có kết quả được xác nhận.'))};
 xhr.send(body instanceof FormData?body:JSON.stringify(body));
})}
function valid(file,kind){return file.size<=(kind==='video'?50:20)*1024*1024&&(kind==='video'?/\.(mp4|mov|webm)$/i:/\.(jpe?g|png|webp)$/i).test(file.name)}
async function decode(file){if(!valid(file,'image'))throw Error('Chọn ảnh JPG, PNG hoặc WebP, tối đa 20 MB.');const url=URL.createObjectURL(file);try{await new Promise((resolve,reject)=>{const img=new Image();img.onload=resolve;img.onerror=()=>reject(Error('Ảnh không đọc được. Hãy chọn lại.'));img.src=url});return url}catch(e){URL.revokeObjectURL(url);throw e}}
async function assign(shot,file){const url=await decode(file);invalidate();if(shot.url)URL.revokeObjectURL(shot.url);Object.assign(shot,{file,url,assetId:null,text:'',warning:'',expanded:true});renderList();seek(0);nextStep()}
function renderList(){
 const list=$('tcList');list.replaceChildren();shots.forEach((shot,index)=>{
  const card=document.createElement('details');card.className='tc-scene';card.name='tc-scenes';card.open=shot.expanded;
  const summary=document.createElement('summary'),info=document.createElement('span');info.className='tc-scene-info';summary.addEventListener('click',()=>{if(!card.open){pause();seek(shots.slice(0,index).reduce((n,s)=>n+s.seconds,0));shots.forEach(s=>{if(s!==shot)s.expanded=false});list.querySelectorAll('.tc-scene').forEach(el=>{if(el!==card)el.open=false})}});
  const thumb=shot.url?document.createElement('img'):document.createElement('span');thumb.className='tc-scene-thumb'+(shot.url?'':' tc-scene-empty');if(shot.url){thumb.src=shot.url;thumb.alt='Ảnh cảnh '+(index+1)}else thumb.textContent='Ảnh';
  const title=document.createElement('strong');title.textContent='Cảnh '+(index+1)+(shot.voiceUrl?' · '+shot.seconds.toFixed(1)+'s':'');
  const note=document.createElement('small');note.textContent=shot.text.trim()||shot.file?.name||'Chọn ảnh và lời đọc';info.append(title,note);summary.append(thumb,info);card.append(summary);
  const content=document.createElement('div');content.className='tc-scene-body';
  const picker=document.createElement('label');picker.className='tc-upload';picker.append(document.createTextNode(shot.file?'Đổi ảnh':'Chọn ảnh cho cảnh này'));const input=document.createElement('input');input.id='tcShotFile-'+shot.id;input.type='file';input.accept='image/jpeg,image/png,image/webp';input.setAttribute('aria-label','Chọn ảnh cảnh '+(index+1));input.onchange=()=>{const f=input.files[0];if(f)task('#'+input.id,()=>assign(shot,f))};picker.append(input);content.append(picker);
  const label=document.createElement('label');label.className='tc-field';label.htmlFor='tcText-'+shot.id;label.textContent='Lời AI đọc';const text=document.createElement('textarea');text.id=label.htmlFor;text.value=shot.text;text.maxLength=4000;text.rows=3;text.placeholder='Nhận chữ từ ảnh hoặc nhập lời đọc.';text.setAttribute('aria-label','Lời AI đọc cho cảnh '+(index+1));text.oninput=()=>{voiceStepOpened=false;invalidate();seek(shots.slice(0,index).reduce((n,s)=>n+s.seconds,0));shot.text=text.value;shot.warning='';note.textContent=shot.text.trim()||shot.file?.name||'Chọn ảnh và lời đọc';title.textContent='Cảnh '+(index+1);updateControls();nextStep()};content.append(label,text);
  const voiceLabel=document.createElement('label');voiceLabel.className='tc-field';voiceLabel.htmlFor='tcSceneVoice-'+shot.id;voiceLabel.textContent='Giọng đọc cảnh '+(index+1);const voiceSelect=document.createElement('select');voiceSelect.id=voiceLabel.htmlFor;voiceSelect.setAttribute('aria-label',voiceLabel.textContent);catalog.fill(voiceSelect,{value:shot.voice,emptyLabel:'Dùng giọng mặc định'});voiceSelect.onchange=()=>{shot.voice=voiceSelect.value;invalidate();nextStep()};content.append(voiceLabel,voiceSelect);
  const buttons=document.createElement('div');buttons.className='tc-scene-buttons';if(shot.file&&!shot.text.trim()){const read=document.createElement('button');read.type='button';read.className='tc-secondary';read.textContent='Nhận chữ ảnh này';read.onclick=()=>readImages([shot]);buttons.append(read)}
  const remove=document.createElement('button');remove.type='button';remove.className='tc-remove';remove.textContent='Xóa cảnh';remove.setAttribute('aria-label','Xóa cảnh '+(index+1));remove.onclick=()=>{invalidate();if(shot.url)URL.revokeObjectURL(shot.url);shots.splice(index,1);renderList();seek(0);nextStep()};buttons.append(remove);content.append(buttons);
  if(shot.warning){const warning=document.createElement('p');warning.className='tc-warning';warning.textContent=shot.warning;content.append(warning)}
  if(shot.voiceUrl){const audio=document.createElement('audio');audio.controls=true;audio.preload='metadata';audio.src=shot.voiceUrl;audio.setAttribute('aria-label','Nghe giọng AI cảnh '+(index+1));audio.addEventListener('play',()=>pause(audio));content.append(audio)}
  card.append(content);card.addEventListener('toggle',()=>{if(!card.isConnected)return;shot.expanded=card.open;if(card.open){shots.forEach(s=>{if(s!==shot)s.expanded=false});list.querySelectorAll('.tc-scene').forEach(el=>{if(el!==card)el.open=false})}});list.append(card);
 });updateControls();draw();
}
function readImages(items){if(window.QTBThreadsProjects)return window.QTBThreadsProjects.start('read');return task('#tcImageSection',async()=>{if(!items.length||items.some(s=>!s.file))throw Error('Chọn ảnh cho các cảnh trước.');invalidate();for(let i=0;i<items.length;i++){const s=items[i],form=new FormData();form.append('screenshots',s.file);report('reading','Nhận chữ ảnh '+(shots.indexOf(s)+1)+' / '+shots.length,{current:i,total:items.length,detail:'Đã nhận chữ '+i+'/'+items.length+' ảnh.'});const data=await jsonRequest('/api/motion/threads-read',form);if(typeof data.scenes?.[0]?.text!=='string')throw Error('Máy chủ chưa nhận được chữ của ảnh.');s.text=data.scenes[0].text;s.warning=data.scenes[0].warning||'';if(!s.text.trim())s.warning=s.warning||'Ảnh chưa rõ chữ. Chọn ảnh rõ hơn hoặc nhập lời đọc.'}status('Đã nhận chữ. Mở từng cảnh để kiểm tra lời đọc.');renderList();nextStep()})}
$('tcReadAll').onclick=()=>{try{readImages(filled())}catch(e){status(e.message,true);report('error',e.message,{target:'#tcShots'})}};
$('tcAddScene').onclick=()=>{if(busy||backgroundBusy||shots.length>=10)return;invalidate();shots.forEach(s=>s.expanded=false);shots.push({...makeScene(),expanded:true});renderList();nextStep()};
$('tcShots').onchange=e=>{const files=[...e.target.files];e.target.value='';if(!files.length)return;task('#tcShots',async()=>{const empty=shots.filter(s=>!s.file);if(files.length+shots.length-empty.length>10)throw Error('Tối đa 10 ảnh, mỗi ảnh một cảnh.');const decoded=[];try{for(const file of files)decoded.push({file,url:await decode(file)})}catch(err){decoded.forEach(x=>URL.revokeObjectURL(x.url));throw err}invalidate();const wasEmpty=shots.every(s=>!s.file);for(const item of decoded){const s=empty.shift()||makeScene();if(!shots.includes(s))shots.push(s);Object.assign(s,item,{text:'',warning:''})}if(wasEmpty)shots.forEach((s,i)=>s.expanded=i===0);renderList();seek(0);nextStep()})};
$('tcWorkLink').addEventListener('click',event=>{
 const target=document.getElementById($('tcWorkLink').hash.slice(1));
 const card=target?.closest('.tc-step');
 if(card&&!card.hidden)card.open=true;
 if(target?.matches('input[type=file]')&&!target.disabled){
  event.preventDefault();target.click();
 }
});
$('tcBackground').onchange=e=>{const f=e.target.files[0];if(!f)return;if(!valid(f,'video')){status('Chọn MP4, MOV hoặc WEBM, tối đa 50 MB.',true);report('error','Clip nền không hợp lệ.',{target:'#tcBackground'});e.target.value='';return}invalidate(false);if(background)URL.revokeObjectURL(background.url);background={file:f,url:URL.createObjectURL(f)};video.src=background.url;$('tcBackgroundName').textContent=f.name;updateControls();nextStep()};
video.onloadedmetadata=()=>{seek(0);$('tcPlaceholder').hidden=true};video.onerror=()=>{pause();if(background)URL.revokeObjectURL(background.url);background=null;syncWizard();$('tcPlaceholder').hidden=false;status('Không đọc được clip này. Chọn MP4 H.264.',true);report('error','Không đọc được clip nền.',{target:'#tcBackground'});updateControls()};
$('tcVoice').onchange=()=>{clearVoiceSample();invalidate();renderList();nextStep()};
$('tcMakeVoice').onclick=()=>{if(window.QTBThreadsProjects)return window.QTBThreadsProjects.start('voice');return task('#tcVoiceSection',async()=>{
 hasTexts();clearVoices();report('voicing','Đang tạo giọng cho '+shots.length+' cảnh',{current:0,total:shots.length});
 const data=await jsonRequest('/api/motion/threads-voice',{texts:shots.map(s=>s.text.trim()),voice:$('tcVoice').value,voices:shots.map(s=>s.voice||$('tcVoice').value)},p=>{if(p.stage!=='voice')return;const n=Math.max(0,Math.min(shots.length,Number(p.current)||0));report('voicing','Đã tạo '+n+' / '+shots.length+' giọng',{current:n,total:shots.length,detail:n<shots.length?'Máy chủ đang tạo giọng cảnh '+(n+1)+'.':'Đang xác nhận bộ giọng đọc.'})});
 if(!/^[a-f0-9]{36}$/.test(data.session)||!Array.isArray(data.scenes)||data.scenes.length!==shots.length||data.scenes.some((s,i)=>!Number.isFinite(s.duration)||s.duration<2||s.duration>180||s.url!==('/outputs/threads_voice_'+data.session+'/voice-'+i+'.mp3'))||data.scenes.reduce((n,s)=>n+s.duration,0)>600)throw Error('Giọng đọc trả về không khớp số cảnh hoặc thời lượng.');
 session=data.session;shots.forEach((s,i)=>{s.seconds=data.scenes[i].duration;s.voiceUrl=data.scenes[i].url});seek(0);status('Đã tạo giọng. Ảnh đổi cảnh khi AI đọc xong.');renderList();nextStep();
})};
for(const id of ['tcWidth','tcTop'])$(id).oninput=()=>{invalidate(false);draw();nextStep()};
$('tcPlay').onclick=async()=>{if(playing){pause();return}try{filled();if(!background)throw Error('Chọn clip nền trước.');pause();if(time>=total()-.1)seek(0);video.muted=true;playing=true;const audioPlay=syncSpeech(true);await Promise.all([video.play(),audioPlay]);if(!playing)return;started=performance.now()-time*1000;$('tcPlay').textContent='Tạm dừng';frame=requestAnimationFrame(tick)}catch(e){pause();status(e.message||'Không phát được clip.',true)}};
$('tcForm').onsubmit=e=>{e.preventDefault();if(window.QTBThreadsProjects)return window.QTBThreadsProjects.start('render');task('#tcExportSection',async()=>{
 hasTexts();if(!background)throw Error('Chọn clip nền trước.');if(!session)throw Error('Tạo giọng AI trước khi xuất.');$('tcResult').hidden=true;report('uploading','Đang gửi ảnh và clip nền',{current:0,total:1});
 const form=new FormData();form.append('background',background.file);shots.forEach(s=>form.append('screenshots',s.file));form.append('settings',JSON.stringify({voiceSession:session,texts:shots.map(s=>s.text.trim()),width:Number($('tcWidth').value),top:Number($('tcTop').value)}));
 const data=await jsonRequest('/api/motion/threads-render',form,p=>{if(p.stage==='upload')report('uploading','Đang gửi ảnh và clip nền',{current:p.current,total:p.total,detail:'Đã gửi '+Math.round(100*p.current/p.total)+'% tệp.'});else if(p.stage==='audio')report('audio','Đang chuẩn bị giọng đọc');else if(p.stage==='render')report('rendering','Đang ghép video',{current:p.current,total:p.total,detail:'Máy chủ đã ghép '+Number(p.current||0).toFixed(1)+' / '+Number(p.total||0).toFixed(1)+' giây.'})});
 if(!/^\/outputs\/threads_[a-f0-9]+\/(?:theards|threads)-city\.mp4$/.test(data.url)||!Number.isFinite(data.duration)||data.duration<=0)throw Error('Máy chủ chưa xác nhận video đầu ra hợp lệ.');
 $('tcOutput').src=data.url;$('tcDownload').href=data.url;$('tcResult').hidden=false;status('Đã xuất '+data.duration.toFixed(1)+' giây. Video đã sẵn sàng tải về.');report('done','Video đã xong · '+data.duration.toFixed(1)+' giây',{target:'#tcResult',detail:'Bấm Tải video MP4 để lưu về máy.'});
})};
const panel=$('tcPreviewPanel'),desktop=matchMedia('(min-width:821px)');panel.open=desktop.matches;desktop.addEventListener('change',e=>panel.open=e.matches);panel.addEventListener('toggle',()=>{if(!panel.open)pause()});
$('tcOpenPreview').onclick=()=>{panel.open=true;panel.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})};
function toggleWork(){const more=$('tcWorkMore');more.hidden=!more.hidden;$('tcWorkToggle').setAttribute('aria-expanded',String(!more.hidden))}
$('tcWorkToggle').onclick=toggleWork;window.addEventListener('qtb:qubi-tap',()=>{toggleWork();$('tcWork').scrollIntoView({block:'nearest',behavior:'auto'})});
window.addEventListener('pagehide',e=>{pause();clearVoiceSample();requests.forEach(x=>x.abort());if(!e.persisted){if(background)URL.revokeObjectURL(background.url);shots.forEach(s=>{if(s.url)URL.revokeObjectURL(s.url)})}});
window.QTBThreadsCore={
 snapshot(){return {scenes:shots.map(s=>({id:s.id,file:s.file,assetId:s.assetId||null,text:s.text,voice:s.voice||'',warning:s.warning,seconds:s.seconds,voiceUrl:s.voiceUrl,expanded:s.expanded})),background:background?{file:background.file,assetId:background.assetId||null}:null,voice:$('tcVoice').value,width:Number($('tcWidth').value),top:Number($('tcTop').value)}},
 setAssetIds(saved,captured){for(const scene of saved.scenes){const live=shots.find(s=>String(s.id)===scene.id),old=captured.scenes.find(s=>String(s.id)===scene.id);if(live&&old&&live.file===old.file)live.assetId=scene.assetId}if(background&&captured.background?.file===background.file)background.assetId=saved.background},
 restore(data){pause();status('');if(background?.url)URL.revokeObjectURL(background.url);shots.forEach(s=>{if(s.url)URL.revokeObjectURL(s.url)});shots=(data.scenes||[]).map(s=>({...makeScene(),...s,id:Number(s.id),url:s.file?URL.createObjectURL(s.file):''}));nextId=Math.max(0,...shots.map(s=>s.id));background=data.background?.file?{...data.background,url:URL.createObjectURL(data.background.file)}:null;if(background)video.src=background.url;else{video.removeAttribute('src');video.load()}$('tcPlaceholder').hidden=!background;$('tcBackgroundName').textContent=background?.file.name||'MP4, MOV, WEBM · tối đa 50 MB';clearVoiceSample();$('tcVoice').value=catalog.has(data.voice)?data.voice:catalog.defaultVoice;shots.forEach(s=>{if(s.voice&&!catalog.has(s.voice))s.voice=''});$('tcWidth').value=data.width||92;$('tcTop').value=data.top||12;session=shots.length&&shots.every(s=>s.voiceUrl)?'saved-project':null;currentAudio=-1;time=0;renderList();draw();$('tcResult').hidden=!data.output;if(data.output){$('tcOutput').src=data.output.url;$('tcDownload').href=data.output.url}nextStep()},
 setBusy(value){backgroundBusy=!!value;if(value)pause();updateControls()},report,status,nextStep
};
renderList();nextStep();
})();
