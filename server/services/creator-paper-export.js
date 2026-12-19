'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {check, mux, prepareTrack} = require('./video-eleven-narration');
const {elevenTtsQuote} = require('./service-pricing');
const skillTemplates = require('./creator-skill-templates');
const characterAnimation = require('./creator-character-animation');
const {parseDialogue, alignedCharacters} = require('./creator-character-dialogue');

const TEMPLATE = 'creative/paper-cut';
const MAX_SCENES = 12;
const renderer = path.resolve(__dirname, '../../template-engine/scripts/render-video60-template.mjs');
const characterRenderer = path.resolve(__dirname,'../../template-engine/scripts/render-creator-25d.mjs');
const motifs = [
  ['coast', /hải đăng|đại dương|bờ biển|biển|ocean|coast|lighthouse/iu],
  ['space', /vũ trụ|hành tinh|vệ tinh|mặt trăng|solar|space|planet|moon/iu],
  ['tech', /màn hình|điện tử|máy tính|mực điện|công nghệ|screen|electronic|computer/iu],
  ['city', /thành phố|đô thị|tòa nhà|kiến trúc|city|building|architecture/iu],
];
const voiceIds = new Set(require('../../public/data/elevenlabs-voices.json').voices.map(v => 'eleven:'+v.voice_id));

function inputError(message, status = 400) {
  return Object.assign(Error(message), {status});
}

const MAX_TRAMAI_IMAGES = 25;
const TRAMAI_FPS = 30;
const tramaiTemplates = new Set(require('../../public/videos/tramai-templates/catalog.json').map(template=>template.id));
const isTramai = id => tramaiTemplates.has(id);
const validPng = source => typeof source === 'string' && source.length <= 425000 && /^data:image\/png;base64,iVBORw0KGgo[a-zA-Z0-9+/]+={0,2}$/.test(source);
const validImage = source => typeof source === 'string' && source.length <= 425000 && /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(source);

function prepareStoryboard(storyboard, withVoice, images) {
  const {template_id:templateId, orientation, duration, scenes, voice} = storyboard;
  const skill = skillTemplates.get(templateId);
  const animation=characterAnimation.matches(templateId);
  if (!animation && !skill && !isTramai(templateId)) throw inputError('Mẫu video không hợp lệ.');
  if (!animation && !skill && orientation !== '9:16') throw inputError('Mẫu TraMai dùng video dọc 9:16. Đổi khổ video ở bước 1.');
  if (scenes.length > MAX_TRAMAI_IMAGES) throw inputError('Storyboard hỗ trợ tối đa 25 cảnh.');
  if (withVoice && !voiceIds.has(voice)) throw inputError('Chọn một giọng trong danh sách ElevenLabs.');
  if (images !== undefined && (!images || typeof images !== 'object' || Array.isArray(images) ||
      Object.keys(images).some(id=>!scenes.some(scene=>scene.id===id)))) {
    throw inputError('Có ảnh không thuộc storyboard này.');
  }

  const props = {templateId, fps:TRAMAI_FPS, orientation, qtbImageStoryboard:true, scenes:[]};
  if(animation){
    props.qtbCharacterAnimation=true;
    const character=characterAnimation.normalizeCharacter(storyboard.character);
    if(character)props.character=character;
  }
  if (skill) {
    const {effect,layout,colors,scene3d,visualArts,motionFrames} = skill;
    props.qtbCreatorSkill = true;
    props.style = {effect,layout,colors,scene3d,visualArts,motionFrames};
  }
  const speech = [];
  let chars = 0;
  let coins = 0;
  let estimatedUsd = 0;
  let frames = 0;
  for (const [index,scene] of scenes.entries()) {
    const source = images?.[scene.id];
    if (images !== undefined) {
      if (!animation && (!skill || skill.images==='required') && !source) {
        throw inputError('Cảnh '+(index+1)+' cần một ảnh để dựng.');
      }
      if (source !== undefined && (animation || (!validImage(source) && !(skill?.visualArts && validPng(source))) || skill?.images==='none')) {
        throw inputError('Ảnh của cảnh '+(index+1)+' không hợp lệ hoặc mẫu không hỗ trợ ảnh.');
      }
    }
    const dialogue = animation ? parseDialogue(scene.text) : null;
    const text = dialogue ? dialogue.text : scene.text.trim();
    if (!text) throw inputError('Cảnh '+(index+1)+' cần nội dung sau tên người nói.');
    const durationFrames = Math.max(24, Math.round(scene.seconds * TRAMAI_FPS));
    frames += durationFrames;
    if(animation){
      props.scenes.push({text,durationFrames,action:characterAnimation.sceneAction(scene)});
    }else if (skill) {
      const words = text.split(/\s+/);
      let end = 1;
      while (end < words.length && words.slice(0,end+1).join(' ').length <= 52) end++;
      const opener=skill.visualArts?text.match(/^[^.!?…]+[.!?…](?=\s)/u)?.[0]:undefined;
      const sentence=opener&&opener.length<=76?opener:undefined;
      props.scenes.push({
        headline:sentence||words.slice(0,end).join(' ').slice(0,100),
        body:sentence?text.slice(sentence.length).trim():words.slice(end).join(' '),
        imageSrc:source,durationFrames,
      });
    } else {
      props.scenes.push({
        headline:text, body:text, mediaSrc:'', imageSrc:source, durationFrames,
        includeMediaAudio:false, sceneRole:'body', cameraBaked:true,
      });
    }
    if (withVoice) {
      const quote = elevenTtsQuote(text.length);
      chars += text.length;
      coins += quote.coins;
      estimatedUsd += quote.providerUsd;
      speech.push({voice,narration:text,duration:durationFrames/TRAMAI_FPS,...(dialogue ? {speakers:dialogue.speakers} : {})});
    }
  }
  if (!withVoice && frames > duration * TRAMAI_FPS) {
    throw inputError('Tổng thời lượng các cảnh vượt '+duration+' giây. Giảm thời lượng từng cảnh hoặc chọn video dài hơn.');
  }
  return {props,speech,chars,coins,estimatedUsd,duration:withVoice?duration:frames/TRAMAI_FPS,maxFrames:duration*TRAMAI_FPS};
}

function prepare(storyboard, withVoice, images = {}, fps = 30) {
  if (fps !== 24 && fps !== 30) throw inputError('FPS giấy cắt phải là 24 hoặc 30.');
  if (storyboard.template_id !== TEMPLATE) throw inputError('Chọn mẫu Giấy cắt để xuất storyboard này.');
  if (storyboard.scenes.length > MAX_SCENES) throw inputError('Mẫu giấy cắt hỗ trợ tối đa 12 cảnh.');
  if (!images || typeof images !== 'object' || Array.isArray(images)) throw inputError('Danh sách ảnh không hợp lệ.');
  const ids = new Set(storyboard.scenes.map(scene => scene.id));
  if (Object.keys(images).some(id => !ids.has(id))) throw inputError('Có ảnh không thuộc storyboard này.');

  if (withVoice && !voiceIds.has(storyboard.voice)) throw inputError('Chọn một giọng trong danh sách ElevenLabs.');
  let duration = 0;
  let frames = 0;
  let bytes = 0;
  let chars = 0;
  let coins = 0;
  let estimatedUsd = 0;
  const props = {templateId:TEMPLATE, orientation:storyboard.orientation, fps, scenes:[]};
  const speech = [];
  for (const scene of storyboard.scenes) {
    if (scene.seconds < 1) throw inputError('Mỗi cảnh cần ít nhất 1 giây.');
    const text = scene.text.trim();
    const source = Object.hasOwn(images,scene.id) ? images[scene.id] : '';
    if (source) {
      if (!validImage(source)) {
        throw inputError('Ảnh cảnh không hợp lệ hoặc vượt quá 300 KB.');
      }
      bytes += source.length;
      if (bytes > 4000000) throw inputError('Tổng dung lượng ảnh vượt quá giới hạn.');
    }
    duration += scene.seconds;
    const boundary = Math.round(duration * fps);
    const sceneFrames = boundary - frames;
    frames = boundary;
    props.scenes.push({durationFrames:sceneFrames, motif:motifs.find(([,match])=>match.test(text))?.[0] || 'nature', ...(source ? {imageSrc:source} : {})});
    if (withVoice) {
      const quote = elevenTtsQuote(text.length);
      chars += text.length;
      coins += quote.coins;
      estimatedUsd += quote.providerUsd;
      speech.push({voice:storyboard.voice, narration:text,duration:sceneFrames/fps});
    }
  }
  if (duration > 180 + 1e-6) throw inputError('Tổng thời lượng tối đa 3 phút.');
  return {props,speech,chars,coins,estimatedUsd,duration:frames/fps};
}

function runRender(input, output, signal, onProgress, rendererFile = renderer) {
  return new Promise((resolve,reject) => {
    const group = process.platform !== 'win32';
    const child = spawn(process.execPath,[rendererFile,input,output], {
      cwd:path.resolve(path.dirname(rendererFile),'..'),windowsHide:true,detached:group,stdio:['ignore','pipe','pipe'],
    });
    let outputBuffer = '';
    let error = '';
    let force;
    function stop() {
      const kill = (event) => {
        try {group ? process.kill(-child.pid,event) : child.kill(event);} catch {}
      };
      if(!child.pid) return;
      kill('SIGTERM');
      force = setTimeout(()=>kill('SIGKILL'),5000);
      force.unref();
    }
    signal.addEventListener('abort',stop,{once:true});
    if(signal.aborted) stop();
    child.stdout.on('data',bytes=>{
      const lines=(outputBuffer+bytes).split('\n');
      outputBuffer=lines.pop().slice(-2000);
      for (const line of lines) {
        try {
          const {progress,audit}=JSON.parse(line);
          if(Number.isFinite(progress)) onProgress(Math.max(2,Math.min(90,progress)));
          if(audit && (audit.dark.length || audit.bright.length || audit.flashes.length || audit.motionSpikes?.length || audit.longestHold >= 12)){
            console.warn('[creator-25d] Các mốc cần xem lại:', JSON.stringify({
              longestHold:audit.longestHold, dark:audit.dark.slice(0,12),
              bright:audit.bright.slice(0,12), flashes:audit.flashes.slice(0,12),
              motionSpikes:audit.motionSpikes, largestJump:audit.largestJump,
            }));
          }
        } catch {}
      }
    });
    child.stderr.on('data',bytes=>{error=(error+bytes).slice(-2400);});
    child.once('error',reject);
    child.once('close',code=>{
      signal.removeEventListener('abort',stop);
      clearTimeout(force);
      if(signal.aborted) return reject(signal.reason);
      if(code!==0 || !fs.existsSync(output)){
        console.error('[creator] render failed:',error);
        return reject(Error(rendererFile===characterRenderer?'Không xuất được video 2.5D. Kiểm tra Chromium và FFmpeg.':
          'Không xuất được video. Kiểm tra cài đặt Remotion, Chrome và FFmpeg.'));
      }
      resolve();
    });
  });
}

async function render(prepared, dir, signal, progress, renderVisual) {
  check(prepared.speech);
  const scratch = path.join(dir,'render');
  fs.mkdirSync(scratch,{recursive:true});
  const input = path.join(scratch,'props.json');
  const output = path.join(scratch,'video.mp4');
  try {
    const alignVoice = prepared.props.qtbImageStoryboard && prepared.speech.length > 0;
    if (alignVoice) {
      const {scenes} = prepared.props;
      let totalFrames = 0;
      for (const [index,scene] of prepared.speech.entries()) {
        progress('voice',2+Math.floor(22*index/scenes.length));
        signal.throwIfAborted();
        scene.track = await prepareTrack(scene,path.join(scratch,'voice-'+index+'.mp3'),signal);
        const frames = Math.max(24,Math.ceil((scene.track.seconds+0.12)*TRAMAI_FPS));
        totalFrames += frames;
        if (totalFrames+(scenes.length-index-1)*24 > prepared.maxFrames) {
          throw inputError('Lời đọc dài hơn giới hạn '+prepared.duration+' giây. Rút gọn lời đọc hoặc chọn video dài hơn.');
        }
        scenes[index].durationFrames = frames;
        scene.duration = frames/TRAMAI_FPS;
        if (scene.speakers) {
          scenes[index].dialogue = {speakers:scene.speakers, seconds:scene.track.seconds,
            characters:alignedCharacters(scene.track.alignment,scene.narration,scene.track.seconds)};
        }
      }
    }
    const stage=renderVisual?'agent':'render';
    const report=n=>progress(stage,alignVoice?25+Math.floor(n*0.72):n);
    progress(stage,alignVoice?25:2);
    if(renderVisual)await renderVisual(prepared.props,output,signal,report);
    else{
      fs.writeFileSync(input,JSON.stringify(prepared.props),{mode:0o600});
      await runRender(input,output,signal,report,prepared.props.qtbCharacterAnimation?characterRenderer:renderer);
    }
    signal.throwIfAborted();
    if (prepared.speech.length) {
      progress(alignVoice?'mix':'voice',92);
      await mux(output,prepared.speech,{signal});
    }
    signal.throwIfAborted();
    fs.renameSync(output,path.join(dir,'video.mp4'));
  } finally {
    fs.rmSync(scratch,{recursive:true,force:true});
  }
}

module.exports = {TEMPLATE, MAX_TRAMAI_IMAGES, isTramai, prepare, prepareStoryboard, prepareTramai:prepareStoryboard, render, check};
