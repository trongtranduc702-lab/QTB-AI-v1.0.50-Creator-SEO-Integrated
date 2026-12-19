'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {safeMediaMime,validateUploadedFile}=require('./upload-security');
const hex=id=>/^[a-f0-9]{24}$/.test(String(id));
function fail(message,status=400){const e=Error(message);e.status=status;throw e}
function createStore({root,maxBytes=2*1024**3,maxCount=100,maxTotalBytes=50*1024**3}={}){
 fs.mkdirSync(root,{recursive:true});let chain=Promise.resolve(),pending=0;
 const key=owner=>crypto.createHash('sha256').update(String(owner)).digest('hex').slice(0,32),dir=owner=>path.join(root,key(owner));
 function read(owner,id){if(!hex(id))return null;try{const m=JSON.parse(fs.readFileSync(path.join(dir(owner),id+'.json')));if(m.ownerId!==String(owner)||m.id!==id||!fs.existsSync(path.join(dir(owner),id+'.bin')))return null;return {...m,path:path.join(dir(owner),id+'.bin')}}catch(_){return null}}
 const view=m=>({id:m.id,name:m.name,mime:m.mime,size:m.size,tags:m.tags||[],createdAt:m.createdAt,fileUrl:`/api/studio-hub/media/${m.id}/file`});
 function list(owner){try{return fs.readdirSync(dir(owner)).filter(n=>/^[a-f0-9]{24}\.json$/.test(n)).map(n=>read(owner,n.slice(0,-5))).filter(Boolean).map(view).sort((a,b)=>b.createdAt-a.createdAt)}catch(_){return []}}
 function write(owner,m){fs.mkdirSync(dir(owner),{recursive:true});const p=path.join(dir(owner),m.id+'.json');const {path:ignored,...raw}=m;fs.writeFileSync(p+'.tmp',JSON.stringify(raw));fs.renameSync(p+'.tmp',p)}
 async function add(owner,source,{name,tags=[]}={}){
  if(pending>=8)fail('Đang có nhiều tệp chờ lưu. Thử lại sau.',429);pending++;
  const job=chain.then(async()=>{const f={path:source.path,originalname:name||source.name,mimetype:source.mime};if(!validateUploadedFile(f,['image','video','audio']))fail('Chỉ nhận ảnh, video hoặc MP3/WAV/OGG/FLAC hợp lệ.');const mime=safeMediaMime(source.path);if(!mime)fail('Định dạng media chưa được hỗ trợ.');const size=fs.statSync(source.path).size;if(size>500*1024**2||!size)fail('Mỗi tệp tối đa 500 MB.',413);
   const h=crypto.createHash('sha256');for await(const b of fs.createReadStream(source.path))h.update(b);const hash=h.digest('hex');const rows=list(owner),existing=rows.map(r=>read(owner,r.id)).find(r=>r.hash===hash);if(existing)return view(existing);
   if(rows.length>=maxCount||rows.reduce((n,r)=>n+r.size,0)+size>maxBytes||totalBytes()+size>maxTotalBytes)fail('Kho cá nhân tối đa 100 tệp và 2 GB. Xóa tệp không dùng trước.',413);
   const id=crypto.randomBytes(12).toString('hex');fs.mkdirSync(dir(owner),{recursive:true});const target=path.join(dir(owner),id+'.bin');try{try{fs.linkSync(source.path,target)}catch(_){fs.copyFileSync(source.path,target)}const m={id,ownerId:String(owner),name:String(name||source.name||'media').replace(/[\r\n]/g,' ').slice(0,180),mime,size,hash,tags:cleanTags(tags),createdAt:Date.now()};write(owner,m);return view(m)}catch(e){fs.rmSync(target,{force:true});throw e}
  });chain=job.catch(()=>{});try{return await job}finally{pending--}
 }
 function totalBytes(){let n=0;for(const owner of fs.readdirSync(root).filter(v=>/^[a-f0-9]{32}$/.test(v))){for(const f of fs.readdirSync(path.join(root,owner)).filter(v=>/^[a-f0-9]{24}\.json$/.test(v))){try{const m=JSON.parse(fs.readFileSync(path.join(root,owner,f)));n+=Number(m.size)||0}catch(_){}}}return n}
 function cleanTags(tags){if(!Array.isArray(tags))return [];return [...new Set(tags.map(t=>String(t).trim().slice(0,30)).filter(Boolean))].slice(0,8)}
 function update(owner,id,body){const m=read(owner,id);if(!m)fail('Không tìm thấy media.',404);if(body.name!==undefined){const name=String(body.name).replace(/[\r\n]/g,' ').trim().slice(0,180);if(!name)fail('Tên tệp không được trống.');m.name=name}if(body.tags!==undefined)m.tags=cleanTags(body.tags);write(owner,m);return view(m)}
 function remove(owner,id){const m=read(owner,id);if(!m)fail('Không tìm thấy media.',404);fs.rmSync(m.path,{force:true});fs.rmSync(path.join(dir(owner),id+'.json'),{force:true})}
 return {add,list,read,view,update,remove};
}
let singleton;function getStore(){return singleton||(singleton=createStore({root:path.join(require('../storage').DATA_ROOT,'personal-media')}))}
module.exports={createStore,getStore};
