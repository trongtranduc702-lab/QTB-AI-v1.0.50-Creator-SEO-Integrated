'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),vm=require('vm');
const {creatorOutputAccess}=require('../server/services/creator-output-access');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-access-')),id='1234567890abcdef1234';
fs.mkdirSync(path.join(root,'creator-render-jobs',id),{recursive:true});
fs.writeFileSync(path.join(root,'creator-render-jobs',id,'status.json'),JSON.stringify({ownerId:'A'}));
process.on('exit',()=>fs.rmSync(root,{recursive:true,force:true}));
function access(url,user){let code=200,passed=false,headers={};creatorOutputAccess(root)({path:url,user:user?{userId:user}:null},{setHeader(k,v){headers[k]=v},status(c){code=c;return this},end(){}},()=>passed=true);return {code,passed,headers};}
for(const file of ['output.mp4','captions.srt'])test('owner only: '+file,()=>{
 const url=`/outputs/video60_job_${id}/${file}`;
 a.ok(access(url,'A').passed);a.equal(access(url,'B').code,404);a.equal(access(url).code,401);a.equal(access(url,'A').headers['Cache-Control'],'private, no-store');
});
test('encoded output prefix still guarded, intermediate files denied',()=>{
 a.equal(access(`/%6futputs/video60_job_${id}/output.mp4`,'B').code,404);
 a.equal(access(`/outputs/video60_job_${id}/template-props.json`,'A').code,404);
 a.equal(access(`/outputs/../outputs/video60_job_${id}/output.mp4`,'A').code,404);
});
test('missing or unowned job fails closed; public template assets remain available',()=>{
 a.equal(access('/outputs/video60_job_aaaaaaaaaaaaaaaaaaaa/output.mp4','A').code,404);
 a.ok(access('/videos/templates/demo.mp4').passed);
});
test('project without ownership shares is denied; workspace permission still applies',()=>{
 const src=fs.readFileSync(path.join(__dirname,'../server/routes/video60.js'),'utf8');
 const fn=src.slice(src.indexOf('function hasProjectAccess('),src.indexOf('function requireCreatorUser('));
 let shares=[];const ctx=vm.createContext({projectShares:()=>shares,workspacePlatform:{currentUserId:req=>req.user,canAccessProject:uid=>uid==='A'}});
 vm.runInContext(fn,ctx);a.equal(ctx.hasProjectAccess({user:'B'},'p'),false);a.equal(ctx.hasProjectAccess({user:'A'},'p'),false);
 shares=[{projectId:'p'}];a.equal(ctx.hasProjectAccess({user:'B'},'p'),false);a.equal(ctx.hasProjectAccess({user:'A'},'p'),true);
});
