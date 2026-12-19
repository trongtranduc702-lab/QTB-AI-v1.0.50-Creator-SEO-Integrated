'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { DATA_ROOT } = require('../storage');
const { validateUploadedFile,safeMediaMime } = require('./upload-security');

const ROOT = path.join(DATA_ROOT, 'creator-assets');
fs.mkdirSync(ROOT, { recursive: true });

function safeProjectId(value) {
  const clean = String(value || '').trim();
  return /^[a-zA-Z0-9_-]{6,100}$/.test(clean) ? clean : '';
}
function safeAssetId(value) {
  const clean = String(value || '').trim();
  return /^[a-f0-9]{20}$/i.test(clean) ? clean : '';
}
function safeExt(file) {
  const ext = path.extname(String(file?.originalname || file?.name || '')).toLowerCase();
  if (/^\.(mp4|mov|mkv|webm|avi|m4v|jpg|jpeg|png|webp)$/.test(ext)) return ext;
  return String(file?.mimetype || file?.mime || '').startsWith('image/') ? '.jpg' : '.mp4';
}
function projectDir(projectId) {
  const safe = safeProjectId(projectId);
  return safe ? path.join(ROOT, safe) : '';
}
function metaPath(projectId, assetId) {
  const dir = projectDir(projectId), id = safeAssetId(assetId);
  return dir && id ? path.join(dir, `${id}.json`) : '';
}
function atomicWrite(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}
function hashFile(filePath) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(1024 * 1024);
    while (true) {
      const n = fs.readSync(fd, buf, 0, buf.length, null);
      if (!n) break;
      h.update(buf.subarray(0, n));
    }
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}
function publicRecord(meta) {
  if (!meta) return null;
  return {
    id: meta.id,
    projectId: meta.projectId,
    name: meta.name,
    mime: meta.mime,
    size: meta.size,
    hash: meta.hash,
    width: meta.width || null,
    height: meta.height || null,
    duration: meta.duration || null,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
    tags: Array.isArray(meta.tags) ? meta.tags : [],
    fileUrl: `/api/video60/creator-assets/${meta.id}/file?projectId=${encodeURIComponent(meta.projectId)}`,
    thumbUrl: meta.thumbnailPath && fs.existsSync(meta.thumbnailPath) ? `/api/video60/creator-assets/${meta.id}/thumb?projectId=${encodeURIComponent(meta.projectId)}` : null,
  };
}
function readMeta(projectId, assetId) {
  const file = metaPath(projectId, assetId);
  if (!file || !fs.existsSync(file)) return null;
  try {
    const meta = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!meta.path || !fs.existsSync(meta.path)) return null;
    return meta;
  } catch (_) { return null; }
}
function list(projectId) {
  const dir = projectDir(projectId);
  if (!dir || !fs.existsSync(dir)) return [];
  const rows = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!ent.isFile() || !/^[a-f0-9]{20}\.json$/i.test(ent.name)) continue;
    const meta = readMeta(projectId, ent.name.slice(0, -5));
    if (meta) rows.push(publicRecord(meta));
  }
  rows.sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
  return rows;
}
function findDuplicate(projectId, hash) {
  const dir = projectDir(projectId);
  if (!dir || !fs.existsSync(dir)) return null;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!ent.isFile() || !ent.name.endsWith('.json')) continue;
    try {
      const meta = JSON.parse(fs.readFileSync(path.join(dir, ent.name), 'utf8'));
      if (meta.hash === hash && meta.path && fs.existsSync(meta.path)) return meta;
    } catch (_) {}
  }
  return null;
}
function probeMedia(filePath) {
  const ffprobe = String(process.env.FFPROBE_PATH || 'ffprobe').trim();
  const r = spawnSync(ffprobe, ['-v','error','-show_entries','format=duration:stream=width,height','-of','json',filePath], { windowsHide:true, encoding:'utf8', timeout:12000 });
  if (r.status !== 0) return {};
  try {
    const d = JSON.parse(r.stdout || '{}');
    const video = Array.isArray(d.streams) ? d.streams.find(s => Number(s.width) > 0 && Number(s.height) > 0) : null;
    return { width:Number(video?.width)||null, height:Number(video?.height)||null, duration:Number(d.format?.duration)||null };
  } catch (_) { return {}; }
}
function makeThumbnail(filePath, thumbnailPath, mime) {
  const ffmpeg = String(process.env.FFMPEG_PATH || 'ffmpeg').trim();
  const isImage = String(mime || '').startsWith('image/');
  const args = isImage
    ? ['-y','-i',filePath,'-frames:v','1','-vf',"scale='min(480,iw)':-2",'-q:v','5',thumbnailPath]
    : ['-y','-ss','0.25','-i',filePath,'-frames:v','1','-vf',"scale='min(480,iw)':-2",'-q:v','5',thumbnailPath];
  const r = spawnSync(ffmpeg, args, { windowsHide:true, encoding:'utf8', timeout:30000 });
  return r.status === 0 && fs.existsSync(thumbnailPath);
}
function ingest(projectId, file, options = {}) {
  const safeProject = safeProjectId(projectId);
  if (!safeProject || !file?.path || !fs.existsSync(file.path)) throw new Error('Asset/project không hợp lệ.');
  if (!validateUploadedFile(file, ['image', 'video'])) {
    try { fs.rmSync(file.path, { force: true }); } catch (_) {}
    throw new Error('Asset không phải ảnh hoặc video hợp lệ.');
  }
  file.mimetype=safeMediaMime(file.path);
  const dir = projectDir(safeProject); fs.mkdirSync(dir, { recursive:true });
  const hash = hashFile(file.path);
  const duplicate = findDuplicate(safeProject, hash);
  if (duplicate) {
    try { fs.unlinkSync(file.path); } catch (_) {}
    duplicate.updatedAt = Date.now(); atomicWrite(metaPath(safeProject, duplicate.id), duplicate);
    return { record:publicRecord(duplicate), duplicate:true };
  }
  const id = crypto.randomBytes(10).toString('hex');
  const ext = safeExt(file);
  const target = path.join(dir, `${id}${ext}`);
  fs.renameSync(file.path, target); file.path = '';
  const thumbnailPath = path.join(dir, `${id}.thumb.jpg`);
  const probe = probeMedia(target);
  makeThumbnail(target, thumbnailPath, file.mimetype);
  const now = Date.now();
  const meta = {
    id, projectId:safeProject, name:String(file.originalname || 'asset').replace(/[\r\n\t]/g,' ').trim().slice(0,180),
    mime:String(file.mimetype || ''), size:Number(file.size || fs.statSync(target).size || 0), hash, path:target,
    thumbnailPath:fs.existsSync(thumbnailPath)?thumbnailPath:null, width:probe.width, height:probe.height, duration:probe.duration,
    tags:Array.isArray(options.tags)?options.tags.map(x=>String(x).trim().slice(0,40)).filter(Boolean).slice(0,12):[],
    createdAt:now, updatedAt:now,
  };
  atomicWrite(metaPath(safeProject, id), meta);
  return { record:publicRecord(meta), duplicate:false };
}
function remove(projectId, assetId) {
  const meta = readMeta(projectId, assetId);
  if (!meta) return false;
  for (const p of [meta.path, meta.thumbnailPath, metaPath(projectId, assetId)]) {
    try { if (p && fs.existsSync(p)) fs.rmSync(p, { force:true }); } catch (_) {}
  }
  return true;
}
function cleanup(projectId, usedIds = []) {
  const keep = new Set((usedIds || []).map(safeAssetId).filter(Boolean));
  let removed = 0;
  for (const rec of list(projectId)) if (!keep.has(rec.id) && remove(projectId, rec.id)) removed += 1;
  return removed;
}
function resolve(projectId, assetId) {
  const meta = readMeta(projectId, assetId);
  return meta ? { id:meta.id, path:meta.path, mime:meta.mime, name:meta.name, size:meta.size, hash:meta.hash, width:meta.width||null, height:meta.height||null, duration:meta.duration||null, tags:Array.isArray(meta.tags)?meta.tags:[], persistent:true } : null;
}
function stats(projectId) {
  const rows = list(projectId);
  return { count:rows.length, bytes:rows.reduce((n, x) => n + Number(x.size || 0), 0), duplicates:0 };
}

module.exports = { ROOT, safeProjectId, safeAssetId, list, readMeta, publicRecord, ingest, remove, cleanup, resolve, stats, probeMedia };

module.exports.duplicateProject=function(from,to){
 const source=projectDir(from),target=projectDir(to);if(!source||!target)throw Error('Project không hợp lệ.');if(!fs.existsSync(source))return;if(fs.existsSync(target))throw Error('Thư viện đích đã tồn tại.');fs.mkdirSync(target,{recursive:true});
 try{for(const rec of list(from)){const m=readMeta(from,rec.id),ext=path.extname(m.path),p=path.join(target,m.id+ext),thumb=m.thumbnailPath?path.join(target,m.id+'.thumb.jpg'):null;try{fs.linkSync(m.path,p)}catch(_){fs.copyFileSync(m.path,p)}if(thumb){try{fs.linkSync(m.thumbnailPath,thumb)}catch(_){fs.copyFileSync(m.thumbnailPath,thumb)}}atomicWrite(metaPath(to,m.id),{...m,projectId:to,path:p,thumbnailPath:thumb})}}catch(e){fs.rmSync(target,{recursive:true,force:true});throw e}
};
module.exports.removeProject=function(id){const folder=projectDir(id);if(folder)fs.rmSync(folder,{recursive:true,force:true})};
