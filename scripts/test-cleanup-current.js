#!/usr/bin/env node
'use strict';
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const pkg=require('../package.json');
const missing=[];
for(const [name,cmd] of Object.entries(pkg.scripts||{})){
  const matches=[...cmd.matchAll(/node\s+(?:--test\s+)?(scripts\/[\w.\/-]+\.js)/g)];
  for(const m of matches){if(!fs.existsSync(path.join(root,m[1])))missing.push(`${name}:${m[1]}`)}
}
const publicHtml=[];
(function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const f=path.join(d,e.name);if(e.isDirectory())walk(f);else if(f.endsWith('.html'))publicHtml.push(f)}})(path.join(root,'public'));
const appHtml=publicHtml.filter(f=>!path.relative(path.join(root,'public'),f).replace(/\\/g,'/').startsWith('effects/'));
const layouts=require('./ui-layout-contracts');
const assertions=[
 ['all package script JS targets exist',missing.length===0],
 ['app pages retained including Studio Hub and archived Creator',appHtml.length>=34&&fs.existsSync(path.join(root,'public/studio-hub.html'))&&publicHtml.length>=appHtml.length],
 ['Easy Edit retained',fs.readFileSync(path.join(root,'public/creator-legacy.html'),'utf8').includes('qtb-creator-easy-edit-v103.js')],
 ['Declutter or dedicated editor/admin layout retained',appHtml.every(f=>{const text=fs.readFileSync(f,'utf8'),layout=layouts[path.basename(f)];return layout?layout.every(token=>text.includes(token)):text.includes('qtb-declutter-v104.css')})],
 ['Qubi retained',fs.existsSync(path.join(root,'public/js/qtb-qubi.js'))],
 ['media runtime retained',fs.existsSync(path.join(root,'scripts/media-runtime-preflight-v102.js'))],
 ['package has no historical release:v* commands',!Object.keys(pkg.scripts).some(k=>/^release:v/.test(k))],
 ['main check chain is concise',(pkg.scripts.check.match(/npm run/g)||[]).length<=10]
];
let fail=0;for(const [n,ok] of assertions){console.log(`${ok?'✅':'❌'} ${n}`);if(!ok)fail++;}
if(missing.length)console.log(missing.join('\n'));
if(fail)process.exit(1);
console.log(`\nCleanup behavior contract: ${assertions.length}/${assertions.length} PASS`);
