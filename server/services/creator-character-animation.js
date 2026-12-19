'use strict';

const template = Object.freeze({
  id:'creator/character-25d',
  name:'Kim và viên đá bí ẩn',
  kind:'character-25d',
  sourceName:'Hoạt hình kể chuyện 2.5D',
  category:'creative',
  images:'none',
  scene3d:true,
  max_seconds:180,
  preview:'/videos/creator-25d/kim-xuyen-ho-den.mp4?v=kim-default-2',
  poster:'/videos/creator-25d/kim-xuyen-ho-den.jpg?v=kim-default-2',
  description:'Nhân vật Kim trong trạm 3D với ba hành động chọn theo từng cảnh.',
  actions:[
    {id:'auto',label:'Tự chọn theo nội dung'},
    {id:'inspect',label:'Quan sát trong trạm'},
    {id:'touch',label:'Chạm đá và kích hoạt'},
    {id:'portal',label:'Xuyên hố đen ra vũ trụ'},
  ],
});

function matches(id) {return id===template.id;}
function validAction(action) {return template.actions.some(item=>item.id===action);}
function sceneAction(scene) {
  if(scene.action && scene.action!=='auto' && validAction(scene.action))return scene.action;
  if(/hố\s*đen|xuyên\s*(?:cổng|không gian)|ngoài\s*quỹ\s*đạo|black\s*hole|warp\s*portal|黑洞/iu.test(scene.text))return 'portal';
  if(/chạm|nhấn|bấm|kích\s*hoạt|touch|press|activat|触摸|按下/iu.test(scene.text))return 'touch';
  return 'inspect';
}

function normalizeCharacter(settings) {
  if (settings === undefined || settings === null) return undefined;
  const invalid = message => { throw Object.assign(Error(message),{status:400}); };
  if (typeof settings!=='object' || Array.isArray(settings)) invalid('Cài đặt nhân vật không hợp lệ.');
  if (settings.image != null) {
    const source=settings.image;
    const prefix='data:image/png;base64,';
    if (typeof source!=='string' || source.length>425000 ||
        !/^data:image\/png;base64,iVBORw0KGgo[a-zA-Z0-9+/]+={0,2}$/.test(source)) {
      invalid('Ảnh nhân vật phải là PNG nền trong, tối đa 300 KB sau khi nén.');
    }
    const data=Buffer.from(source.slice(prefix.length),'base64');
    if (data.length<33 || data.readUInt32BE(8)!==13 || data.toString('ascii',12,16)!=='IHDR' ||
        !data.readUInt32BE(16) || !data.readUInt32BE(20) || data.readUInt32BE(16)>1080 ||
        data.readUInt32BE(20)>1080 || ![4,6].includes(data[25])) {
      invalid('Ảnh nhân vật phải là PNG có kênh trong suốt, tối đa 1080 px mỗi chiều.');
    }
    return {image:source};
  }
  if (settings.coat != null) {
    if (typeof settings.coat!=='string' || !/^#[0-9a-f]{6}$/i.test(settings.coat)) invalid('Màu áo không hợp lệ.');
    return {coat:settings.coat.toLowerCase()};
  }
  return undefined;
}

module.exports={template,matches,validAction,sceneAction,normalizeCharacter};
