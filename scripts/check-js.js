#!/usr/bin/env node
'use strict';
/** QTB.AI — fast single-process JavaScript syntax audit before deploy. */
const fs=require('fs');
const path=require('path');
const vm=require('vm');
const root=path.join(__dirname,'..');
const includeDirs=['server','public/js','scripts'];
const skipDirs=new Set(['node_modules','.git']);
function walk(dir,out=[]){
  if(!fs.existsSync(dir)) return out;
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    if(skipDirs.has(entry.name)) continue;
    const full=path.join(dir,entry.name);
    if(entry.isDirectory()) walk(full,out);
    else if(entry.isFile()&&entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}
const files=includeDirs.flatMap(d=>walk(path.join(root,d)));
const failures=[];
for(const file of files){
  const rel=path.relative(root,file);
  try{
    let src=fs.readFileSync(file,'utf8');
    if(src.startsWith('#!')) src=src.replace(/^#![^\n]*(?:\n|$)/,'');
    new vm.Script(src,{filename:rel,displayErrors:true});
  }catch(error){failures.push({rel,error});}
}
if(failures.length){
  for(const x of failures){console.error(`\n❌ JS syntax lỗi: ${x.rel}`);console.error(String(x.error?.stack||x.error));}
  console.error(`\nKhông đạt: ${failures.length}/${files.length} file JS lỗi cú pháp.`);process.exit(1);
}
console.log(`✅ JS OK: đã kiểm tra ${files.length} file trong một process.`);
