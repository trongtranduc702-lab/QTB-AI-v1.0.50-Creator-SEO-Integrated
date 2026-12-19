#!/usr/bin/env node
'use strict';
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),pub=path.join(root,'public');
function walk(dir){const out=[];for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())out.push(...walk(p));else out.push(p)}return out}
const sources=walk(pub).filter(f=>/\.(?:html|js|css|webmanifest|json)$/i.test(f));
const targets=[...walk(path.join(pub,'js')).filter(f=>/\.js$/i.test(f)),...walk(path.join(pub,'css')).filter(f=>/\.css$/i.test(f))];
const textCache=new Map();function text(f){if(!textCache.has(f))textCache.set(f,fs.readFileSync(f,'utf8'));return textCache.get(f)}
const orphan=[];
for(const f of targets){const name=path.basename(f);let used=false;for(const src of sources){if(src===f)continue;if(text(src).includes(name)){used=true;break}}if(!used)orphan.push(path.relative(root,f).replace(/\\/g,'/'));}
if(orphan.length){console.error('❌ Public JS/CSS không được tham chiếu:\n - '+orphan.join('\n - '));process.exit(1)}
console.log(`✅ Public asset references OK · ${targets.length} JS/CSS files đều được tham chiếu.`);
