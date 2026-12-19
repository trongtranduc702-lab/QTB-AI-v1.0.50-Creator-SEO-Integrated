'use strict';
const fs=require('fs');
const path=require('path');

let CRC_TABLE=null;
function table(){if(CRC_TABLE)return CRC_TABLE;CRC_TABLE=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);CRC_TABLE[n]=c>>>0;}return CRC_TABLE;}
function crc32File(file){const fd=fs.openSync(file,'r');const buf=Buffer.allocUnsafe(1024*1024);let c=0xFFFFFFFF,pos=0;try{for(;;){const n=fs.readSync(fd,buf,0,buf.length,pos);if(!n)break;pos+=n;const t=table();for(let i=0;i<n;i++)c=t[(c^buf[i])&255]^(c>>>8);}return (c^0xFFFFFFFF)>>>0;}finally{fs.closeSync(fd);}}
function dosTime(date=new Date()){let year=Math.max(1980,date.getFullYear());const time=((date.getHours()&31)<<11)|((date.getMinutes()&63)<<5)|((Math.floor(date.getSeconds()/2))&31);const day=((year-1980)<<9)|((date.getMonth()+1)<<5)|date.getDate();return {time,day};}
function u16(n){const b=Buffer.alloc(2);b.writeUInt16LE(n&0xffff,0);return b;}function u32(n){const b=Buffer.alloc(4);b.writeUInt32LE(n>>>0,0);return b;}
function writeAll(fd,buf){let off=0;while(off<buf.length)off+=fs.writeSync(fd,buf,off,buf.length-off);}
function copyFileToFd(src,dst){const s=fs.openSync(src,'r');const buf=Buffer.allocUnsafe(1024*1024);let pos=0;try{for(;;){const n=fs.readSync(s,buf,0,buf.length,pos);if(!n)break;pos+=n;writeAll(dst,buf.subarray(0,n));}}finally{fs.closeSync(s);}}
function safeEntry(name){const s=String(name||'').replace(/\\/g,'/').replace(/^\/+/, '');if(!s||s.includes('../')||s.includes('/..'))throw new Error('ZIP entry không hợp lệ.');return s;}
function createZip(outFile,entries){fs.mkdirSync(path.dirname(outFile),{recursive:true});const tmp=outFile+'.tmp';const fd=fs.openSync(tmp,'w');const central=[];let offset=0;try{for(const raw of entries){const file=path.resolve(raw.file);if(!fs.existsSync(file)||!fs.statSync(file).isFile())throw new Error(`Không tìm thấy file: ${file}`);const name=safeEntry(raw.name||path.basename(file));const nameBuf=Buffer.from(name,'utf8');const st=fs.statSync(file);if(st.size>0xFFFFFFFF)throw new Error('ZIP store chỉ hỗ trợ file dưới 4 GB.');const crc=crc32File(file);const dt=dosTime(st.mtime);const header=Buffer.concat([Buffer.from([0x50,0x4b,0x03,0x04]),u16(20),u16(0x0800),u16(0),u16(dt.time),u16(dt.day),u32(crc),u32(st.size),u32(st.size),u16(nameBuf.length),u16(0),nameBuf]);writeAll(fd,header);copyFileToFd(file,fd);central.push({nameBuf,crc,size:st.size,dt,offset});offset+=header.length+st.size;}
let centralSize=0;for(const e of central){const h=Buffer.concat([Buffer.from([0x50,0x4b,0x01,0x02]),u16(20),u16(20),u16(0x0800),u16(0),u16(e.dt.time),u16(e.dt.day),u32(e.crc),u32(e.size),u32(e.size),u16(e.nameBuf.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(e.offset),e.nameBuf]);writeAll(fd,h);centralSize+=h.length;}
const end=Buffer.concat([Buffer.from([0x50,0x4b,0x05,0x06]),u16(0),u16(0),u16(central.length),u16(central.length),u32(centralSize),u32(offset),u16(0)]);writeAll(fd,end);}finally{fs.closeSync(fd);}fs.renameSync(tmp,outFile);return {file:outFile,bytes:fs.statSync(outFile).size,entries:entries.length};}
module.exports={createZip,crc32File};
