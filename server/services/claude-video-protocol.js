'use strict';
const skills = require('./creator-skill-templates');

const sources = Object.freeze({
  xilo:{name:'xilo-opus-video',directory:'xilo-opus-video-xilo-opus-video',bundled:true},
  lemo:{name:'lemo-opuscar',directory:'lemo-opuscar-lemo-opuscar',bundled:true},
  dashi:{name:'dashi-animationstyle',directory:'dashi-animationstyle',bundled:true},
  huashu:{name:'huashu-art-motion',directory:'huashu-art-motion',bundled:true},
  wtt:{name:'wtt-code-video-studio',directory:'Wattter_openSkills-wtt-code-video-studio',bundled:true},
  shotcraft:{name:'video-shotcraft',directory:'video-shotcraft',bundled:true},
  anything:{name:'anything2video',directory:'anything2video',bundled:true},
  mg:{name:'mg-styles-15',directory:'mg-styles-15',bundled:true},
});
const maxBytes = 160*1024*1024;
const maxFrames = 180*30;
const validId = id => typeof id==='string' && /^[a-f0-9]{24}$/.test(id);

function getTemplate(id) {
  const template = skills.get(id);
  if (!template || !Object.hasOwn(sources,template.source)) return null;
  return {template,skill:sources[template.source]};
}

function imageKind(value) {
  if(typeof value!=='string'||value.length>425000)return null;
  if(/^data:image\/jpeg;base64,\/9j\/[a-z0-9+/]+={0,2}$/i.test(value))return 'jpg';
  if(/^data:image\/png;base64,iVBORw0KGgo[a-z0-9+/]+={0,2}$/.test(value))return 'png';
  return null;
}

function normalize(input) {
  const found=getTemplate(input?.templateId);
  if(!found||!['9:16','16:9'].includes(input.orientation)||!Array.isArray(input.scenes)||
      !input.scenes.length||input.scenes.length>25)throw Error('Storyboard Claude không hợp lệ.');
  let frames=0;
  const scenes=input.scenes.map(scene=>{
    if(!scene||typeof scene.text!=='string'||!scene.text.trim()||scene.text.length>5000||
        !Number.isInteger(scene.frames)||scene.frames<24||scene.frames>maxFrames)throw Error('Cảnh Claude không hợp lệ.');
    frames+=scene.frames;
    const image=scene.image??null;
    if((image&&!imageKind(image))||(image&&found.template.images==='none')||(!image&&found.template.images==='required')) {
      throw Error('Ảnh của cảnh không phù hợp với mẫu Claude.');
    }
    return {text:scene.text.trim(),frames:scene.frames,image};
  });
  if(frames>maxFrames)throw Error('Storyboard Claude vượt 3 phút.');
  const wide=input.orientation==='16:9';
  return {...found,scenes,frames,width:wide?1920:1080,height:wide?1080:1920,fps:30};
}

module.exports={sources,maxBytes,validId,getTemplate,imageKind,normalize};
