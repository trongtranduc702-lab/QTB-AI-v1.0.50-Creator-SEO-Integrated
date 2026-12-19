'use strict';

const fs = require('fs');
const path = require('path');

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp)$/i;
const VIDEO_EXT = /\.(mp4|mov|m4v|mkv|webm|avi|mpeg|mpg|3gp)$/i;
const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i;

function extensionOf(file) {
  return path.extname(String(file?.originalname || file?.name || '')).toLowerCase();
}

function declaredKind(file) {
  const mime = String(file?.mimetype || file?.mime || '').toLowerCase();
  const name = String(file?.originalname || file?.name || '');
  if (mime.startsWith('image/') || IMAGE_EXT.test(name)) return 'image';
  if (mime.startsWith('video/') || VIDEO_EXT.test(name)) return 'video';
  if (mime.startsWith('audio/') || AUDIO_EXT.test(name)) return 'audio';
  return '';
}

function allowedFile(file, kinds = ['image', 'video', 'audio']) {
  const kind = declaredKind(file);
  return Boolean(kind && kinds.includes(kind));
}

function readHeader(filePath, length = 32) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(length);
    const read = fs.readSync(fd, buf, 0, length, 0);
    return buf.subarray(0, read);
  } finally {
    fs.closeSync(fd);
  }
}

function matchesSignature(header, kind) {
  if (!header || header.length < 4) return false;
  const ascii = (start, end) => header.subarray(start, end).toString('ascii');
  const image = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff
    || header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    || ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
    || ascii(0, 3) === 'GIF'
    || header[0] === 0x42 && header[1] === 0x4d;
  const video = ascii(4, 8) === 'ftyp' || header.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
    || ascii(0, 4) === 'RIFF' && ['AVI ', 'AVIX'].includes(ascii(8, 12));
  const audio = ascii(0, 3) === 'ID3' || ascii(0, 4) === 'OggS' || ascii(0, 4) === 'fLaC'
    || ascii(0, 4) === 'RIFF' || (header[0] === 0xff && (header[1] & 0xe0) === 0xe0);
  return kind === 'image' ? image : kind === 'video' ? video : kind === 'audio' ? audio : (image || video || audio);
}

function hasValidSignature(file, kinds = ['image', 'video', 'audio']) {
  if (!file?.path || !fs.existsSync(file.path)) return false;
  const kind = declaredKind(file);
  if (!kind || !kinds.includes(kind)) return false;
  try { return matchesSignature(readHeader(file.path), kind); } catch (_) { return false; }
}

function validateUploadedFile(file, kinds = ['image', 'video', 'audio']) {
  return allowedFile(file, kinds) && hasValidSignature(file, kinds);
}

function safeMediaMime(filePath){
 const h=readHeader(filePath);const a=(s,e)=>h.subarray(s,e).toString('ascii');
 if(h[0]===0xff&&h[1]===0xd8&&h[2]===0xff)return 'image/jpeg';
 if(h.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
 if(a(0,4)==='RIFF'&&a(8,12)==='WEBP')return 'image/webp';if(a(0,3)==='GIF')return 'image/gif';if(a(0,2)==='BM')return 'image/bmp';
 if(a(4,8)==='ftyp')return 'video/mp4';if(h.subarray(0,4).equals(Buffer.from([26,69,223,163])))return 'video/webm';if(a(0,4)==='RIFF'&&['AVI ','AVIX'].includes(a(8,12)))return 'video/x-msvideo';if(a(0,3)==='ID3'||h[0]===255&&(h[1]&224)===224)return 'audio/mpeg';if(a(0,4)==='OggS')return 'audio/ogg';if(a(0,4)==='fLaC')return 'audio/flac';if(a(0,4)==='RIFF'&&a(8,12)==='WAVE')return 'audio/wav';return null;
}

module.exports = { safeMediaMime, IMAGE_EXT, VIDEO_EXT, AUDIO_EXT, declaredKind, allowedFile, hasValidSignature, validateUploadedFile, extensionOf };
