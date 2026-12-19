const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const { readDB, writeDB }=require('../data/db');
const workspace=require('./workspace-platform');
const templateContracts=require('./template-contracts');
const { getTemplateContract, normalizeTemplateData }=templateContracts;

function now(){return new Date().toISOString();}
function clean(v,n=120){return String(v||'').replace(/[\r\n\t]/g,' ').trim().slice(0,n);}
function pkgId(){return `wtpl_${crypto.randomBytes(9).toString('hex')}`;}
function ensure(db){workspace.ensure(db);return db;}
function dependencyReport(baseTemplateId){
  const contract=getTemplateContract(baseTemplateId); const missing=[]; const warnings=[];
  if(!contract)missing.push('base_template');
  if(!fs.existsSync(path.join(__dirname,'..','..','template-engine','package.json')))missing.push('template_engine');
  if(!fs.existsSync(path.join(__dirname,'..','..','template-engine','src')))missing.push('template_sources');
  if(contract && !contract.version) warnings.push('Template contract chưa khai báo version.');
  return {ok:missing.length===0,missing,warnings,contractVersion:contract?.version||null};
}
function sanitizePackage(input){
  const baseTemplateId=clean(input?.baseTemplateId,120); const dep=dependencyReport(baseTemplateId); if(!dep.ok){const e=new Error(`Template package thiếu dependency: ${dep.missing.join(', ')}`);e.status=400;throw e;}
  const data=normalizeTemplateData(baseTemplateId,input?.data||{}); let previewUrl=clean(input?.previewUrl,500); if(!previewUrl){try{const cf=path.join(__dirname,'..','..','public','videos','tramai-templates','catalog.json');const rows=JSON.parse(fs.readFileSync(cf,'utf8'));const hit=(Array.isArray(rows)?rows:[]).find(x=>x.id===baseTemplateId);previewUrl=clean(hit?.file,500);}catch(_){}} if(previewUrl && !/^\/(?:videos|images|previews)\//.test(previewUrl) && !/^https:\/\//i.test(previewUrl)){const e=new Error('previewUrl không hợp lệ.');e.status=400;throw e;}
  return {schema:'qtb.workspace-template/v1',name:clean(input?.name,100)||'Workspace Template',description:clean(input?.description,500),baseTemplateId,version:clean(input?.version,40)||'1.0.0',category:clean(input?.category,60)||'custom',tags:Array.isArray(input?.tags)?input.tags.map(x=>clean(x,40)).filter(Boolean).slice(0,20):[],data,style:input?.style&&typeof input.style==='object'?input.style:{},previewUrl,dependencies:dep,enabled:input?.enabled!==false};
}
function list(userId,workspaceId){const db=ensure(readDB());workspace.assertRole(db,workspaceId,userId,'viewer');return db.workspaceTemplates.filter(x=>x.workspaceId===workspaceId).sort((a,b)=>String(b.updatedAt||b.createdAt).localeCompare(String(a.updatedAt||a.createdAt)));}
function install(userId,workspaceId,input){const db=ensure(readDB());workspace.assertRole(db,workspaceId,userId,'editor');const q=workspace.requireWorkspace(db,workspaceId).quota||workspace.defaultQuota();if(db.workspaceTemplates.filter(x=>x.workspaceId===workspaceId).length>=Number(q.templates||100)){const e=new Error('Workspace đã đạt giới hạn template.');e.status=409;throw e;} const pkg=sanitizePackage(input); const row={id:pkgId(),workspaceId,...pkg,installedBy:userId,createdAt:now(),updatedAt:now()}; db.workspaceTemplates.push(row); workspace.ensure(db); db.workspaceActivity.unshift({id:workspace.id('act'),workspaceId,userId,type:'template.installed',meta:{templateId:row.id,name:row.name,baseTemplateId:row.baseTemplateId},at:now()});writeDB(db);return row;}
function update(userId,workspaceId,templateId,patch){const db=ensure(readDB());workspace.assertRole(db,workspaceId,userId,'editor');const row=db.workspaceTemplates.find(x=>x.id===templateId&&x.workspaceId===workspaceId);if(!row){const e=new Error('Không tìm thấy template workspace.');e.status=404;throw e;}db.templateVersions=db.templateVersions||[];db.templateVersions.unshift({id:workspace.id('tplver'),workspaceId,templateId,snapshot:JSON.parse(JSON.stringify(row)),createdAt:now(),createdBy:userId});if(db.templateVersions.length>5000)db.templateVersions.length=5000;const next=sanitizePackage({...row,...patch,baseTemplateId:patch?.baseTemplateId||row.baseTemplateId}); Object.assign(row,next,{id:row.id,workspaceId,installedBy:row.installedBy,createdAt:row.createdAt,updatedAt:now()});writeDB(db);return row;}
function remove(userId,workspaceId,templateId){const db=ensure(readDB());workspace.assertRole(db,workspaceId,userId,'editor');const before=db.workspaceTemplates.length;db.workspaceTemplates=db.workspaceTemplates.filter(x=>!(x.id===templateId&&x.workspaceId===workspaceId));if(before===db.workspaceTemplates.length){const e=new Error('Không tìm thấy template workspace.');e.status=404;throw e;}writeDB(db);return true;}
function exportPackage(userId,workspaceId,templateId){const db=ensure(readDB());workspace.assertRole(db,workspaceId,userId,'viewer');const row=db.workspaceTemplates.find(x=>x.id===templateId&&x.workspaceId===workspaceId);if(!row){const e=new Error('Không tìm thấy template workspace.');e.status=404;throw e;} const {id,workspaceId:_,installedBy,createdAt,updatedAt,...portable}=row; return portable;}
function importPackage(userId,workspaceId,payload){ if(!payload||payload.schema!=='qtb.workspace-template/v1'){const e=new Error('Package không đúng schema qtb.workspace-template/v1.');e.status=400;throw e;} return install(userId,workspaceId,payload); }
function catalog(userId,workspaceId){ const catalogFile=path.join(__dirname,'..','..','public','videos','tramai-templates','catalog.json'); let rows=[]; try{const parsed=JSON.parse(fs.readFileSync(catalogFile,'utf8')); rows=Array.isArray(parsed)?parsed:(parsed.templates||[]);}catch(_){} const base=rows.map(x=>({kind:'builtin',id:x.id||x.templateId,name:x.name||x.label||x.id,version:getTemplateContract(x.id||x.templateId)?.version||null,enabled:true,dependency:dependencyReport(x.id||x.templateId)})); const custom=list(userId,workspaceId).map(x=>({kind:'workspace',...x,dependency:dependencyReport(x.baseTemplateId)})); return {builtin:base,workspace:custom}; }

function versions(userId,workspaceId,templateId){const db=ensure(readDB());workspace.assertRole(db,workspaceId,userId,'viewer');return (db.templateVersions||[]).filter(x=>x.workspaceId===workspaceId&&x.templateId===templateId).slice(0,50);}
function restoreVersion(userId,workspaceId,templateId,versionId){const db=ensure(readDB());workspace.assertRole(db,workspaceId,userId,'editor');const row=db.workspaceTemplates.find(x=>x.id===templateId&&x.workspaceId===workspaceId);const ver=(db.templateVersions||[]).find(x=>x.id===versionId&&x.workspaceId===workspaceId&&x.templateId===templateId);if(!row||!ver){const e=new Error('Không tìm thấy template/version.');e.status=404;throw e;}db.templateVersions.unshift({id:workspace.id('tplver'),workspaceId,templateId,snapshot:JSON.parse(JSON.stringify(row)),createdAt:now(),createdBy:userId});const snap=JSON.parse(JSON.stringify(ver.snapshot));Object.assign(row,snap,{id:templateId,workspaceId,updatedAt:now()});writeDB(db);return row;}

module.exports={versions,restoreVersion,sanitizePackage,dependencyReport,list,install,update,remove,exportPackage,importPackage,catalog};
