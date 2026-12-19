import fs from 'node:fs/promises';import path from 'node:path';import {fetchSafe,sha256,atomicWrite,ensureInside} from './lib/infra-common.mjs';
const [url]=process.argv.slice(2);if(!url)throw new Error('Usage: npm run media:ingest -- https://...');
const root=path.resolve(process.env.QTB_MEDIA_INGEST_DIR??path.join(process.env.QTB_MEDIA_ROOT??'media','ingest'));const maxBytes=Math.max(1,Number(process.env.QTB_MEDIA_MAX_MB??250))*1024*1024;
const res=await fetchSafe(url,{timeoutMs:Number(process.env.QTB_MEDIA_TIMEOUT_MS??30000)});if(!res.ok)throw new Error(`HTTP ${res.status}`);
const type=(res.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();if(!/^(image|video|audio)\//.test(type))throw new Error(`Unsupported content-type ${type||'unknown'}`);
const len=Number(res.headers.get('content-length')||0);if(len>maxBytes)throw new Error(`Media exceeds ${Math.round(maxBytes/1024/1024)} MB`);
const reader=res.body?.getReader();if(!reader)throw new Error('Missing response body');let total=0;const chunks=[];while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>maxBytes)throw new Error('Media exceeded size limit while downloading');chunks.push(Buffer.from(value));}
const buf=Buffer.concat(chunks),hash=sha256(buf);const ext=type.includes('jpeg')?'jpg':type.includes('png')?'png':type.includes('webp')?'webp':type.includes('mp4')?'mp4':type.includes('webm')?'webm':type.includes('mpeg')?'mp3':type.split('/')[1].replace(/[^a-z0-9]/g,'')||'bin';
const file=ensureInside(root,path.join(root,`${hash}.${ext}`));await atomicWrite(file,buf);await atomicWrite(`${file}.json`,JSON.stringify({sourceUrl:url,finalUrl:res.url||url,contentType:type,bytes:buf.length,sha256:hash,ingestedAt:Date.now()},null,2));console.log(file);
