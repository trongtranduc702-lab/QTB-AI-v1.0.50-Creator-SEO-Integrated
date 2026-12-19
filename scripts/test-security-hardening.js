'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-auth-test-'));
process.env.DATA_DIR=scratch;
process.env.APP_BASE_URL='https://qtb.example';
process.env.GOOGLE_CLIENT_ID='test-client';
process.env.GOOGLE_CLIENT_SECRET='test-secret';
process.env.CALLBACK_URL='http://localhost/auth/google/callback';
const security=require('../server/services/security');
function run(fn,overrides={}){
 const req={method:'POST',path:'/api/test',protocol:'https',headers:{host:'qtb.example'},...overrides};
 const res={code:200,status(n){this.code=n;return this},json(v){this.body=v;return this}};
 let passed=false;fn(req,res,()=>{passed=true});return {passed,...res};
}
test('canonical origin rejects forged forwarded host, downgrade and null origins',()=>{
 for(const origin of ['https://evil.example','http://qtb.example','null','https://qtb.example/extra']){
  assert.equal(run(security.originGuard,{headers:{host:'qtb.example',origin,'x-forwarded-host':'evil.example'}}).code,403);
 }
 assert.ok(run(security.originGuard,{headers:{host:'internal:3000',origin:'https://qtb.example','x-forwarded-host':'evil.example'}}).passed);
});
test('fallback origin ignores raw forwarded host',()=>{
 const saved=process.env.APP_BASE_URL,callback=process.env.CALLBACK_URL;
 delete process.env.APP_BASE_URL;delete process.env.CALLBACK_URL;
 try {
  assert.equal(run(security.originGuard,{headers:{host:'qtb.example',origin:'https://evil.example','x-forwarded-host':'evil.example'}}).code,403);
  assert.ok(run(security.originGuard,{headers:{host:'qtb.example',origin:'https://qtb.example'}}).passed);
 }finally{process.env.APP_BASE_URL=saved;process.env.CALLBACK_URL=callback}
});
test('cross-site form navigation cannot mutate protected routes',()=>{
 assert.equal(run(security.fetchMetadataGuard,{headers:{'sec-fetch-site':'cross-site','sec-fetch-mode':'navigate'}}).code,403);
 assert.ok(run(security.fetchMetadataGuard,{method:'GET',headers:{'sec-fetch-site':'cross-site'}}).passed);
});
test('cookie-authenticated requests cannot bypass CSRF by omitting the CSRF cookie',()=>{
 assert.equal(run(security.csrfGuard,{headers:{cookie:'qtb.sid=session'}}).code,403);
 assert.ok(run(security.csrfGuard).passed); // Cookie-free machine clients retain route authentication.
});
test('CSRF malformed and multibyte headers fail without throwing',()=>{
 const token='a'.repeat(48);
 for(const header of ['é'.repeat(48),'b'.repeat(48),'a'.repeat(47),'']){
  assert.equal(run(security.csrfGuard,{headers:{cookie:`qtb.csrf=${token}`,'x-qtb-csrf':header}}).code,403);
 }
 assert.ok(run(security.csrfGuard,{headers:{cookie:`qtb.csrf=${token}`,'x-qtb-csrf':token}}).passed);
});
test('only the exact SePay webhook is exempt from CSRF',()=>{
 const headers={cookie:'qtb.sid=session'};
 for(const p of ['/api/sepay/webhook','/api/sepay/webhook/'])assert.ok(run(security.csrfGuard,{path:p,headers}).passed);
 for(const p of ['/api/sepay-other','/api/sepay/webhook/extra','/api/sepay/unmatched'])assert.equal(run(security.csrfGuard,{path:p,headers}).code,403);
});
test('Google OAuth binds state to the initiating session and rejects replays',async(t)=>{
 const express=require('express'),session=require('express-session'),passport=require('passport');
 const router=require('../server/routes/auth');
 const strategy=passport._strategy('google');
 let exchanges=0;
 strategy._oauth2.getOAuthAccessToken=(code,params,cb)=>{exchanges++;cb(null,'test-access','test-refresh',{})};
 strategy.userProfile=(token,cb)=>cb(null,{});
 strategy._verify=(access,refresh,profile,done)=>done(null,{userId:'google_test',email:'test@example.com'});
 const app=express();app.use(session({secret:'isolated-test-secret',resave:false,saveUninitialized:false}));
 app.use(passport.initialize());app.use(passport.session());app.use('/auth',router);
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
 t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections()}));
 t.after(()=>fs.rmSync(scratch,{recursive:true,force:true}));
 const base=`http://127.0.0.1:${server.address().port}`;
 async function begin(){const res=await fetch(base+'/auth/google',{redirect:'manual'});return {state:new URL(res.headers.get('location')).searchParams.get('state'),cookie:res.headers.get('set-cookie').split(';')[0]}}
 async function callback(state,cookie){return fetch(base+'/auth/google/callback?code=test'+(state?'&state='+encodeURIComponent(state):''),{redirect:'manual',headers:cookie?{cookie}:{}})}
 const a=await begin(),b=await begin();assert.ok(a.state);assert.notEqual(a.state,b.state);
 for(const [state,cookie] of [[a.state,null],[a.state,b.cookie],[null,a.cookie]]){
  const res=await callback(state,cookie);assert.match(res.headers.get('location'),/login=fail/);
 }
 assert.equal(exchanges,0);
 const c=await begin();const success=await callback(c.state,c.cookie);assert.equal(success.headers.get('location'),'/?login=success');assert.equal(exchanges,1);
 const replay=await callback(c.state,c.cookie);assert.match(replay.headers.get('location'),/login=fail/);assert.equal(exchanges,1);
});
test('Threads media is private to its owner; metadata and old unowned files are denied',()=>{
 const {threadsOutputAccess}=require('../server/services/threads-output-access');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-owner-test-'));
 const old=process.env.NODE_ENV;process.env.NODE_ENV='production';
 const folder='threads_voice_'+'a'.repeat(36),video='threads_'+'b'.repeat(18);
 fs.mkdirSync(path.join(dir,folder));fs.mkdirSync(path.join(dir,video));
 fs.writeFileSync(path.join(dir,folder,'.owner.json'),JSON.stringify({ownerId:'owner-a'}));
 fs.writeFileSync(path.join(dir,video,'.owner.json'),JSON.stringify({ownerId:'owner-a'}));
 function check(route,user){let passed=false;const res={code:200,setHeader(){},status(n){this.code=n;return this},end(){}};threadsOutputAccess(dir)({path:route,user},res,()=>{passed=true});return {passed,code:res.code}}
 try{
  for(const route of [`/outputs/${folder}/voice-0.mp3`,`/outputs/${video}/theards-city.mp4`]){
   assert.equal(check(route).code,401);assert.equal(check(route,{userId:'owner-b'}).code,404);assert.ok(check(route,{userId:'owner-a'}).passed);
  }
  for(const route of [`/outputs/${folder}/.owner.json`,`/outputs/${folder}/.session.json`,`/outputs/${video}/narration.m4a`])assert.equal(check(route,{userId:'owner-a'}).code,404);
  fs.unlinkSync(path.join(dir,folder,'.owner.json'));
  assert.equal(check(`/outputs/${folder}/voice-0.mp3`,{userId:'owner-a'}).code,404);
  assert.ok(check('/outputs/unrelated/output.mp4').passed);
 }finally{if(old===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=old;fs.rmSync(dir,{recursive:true,force:true})}
});
test('production media mutation guard rejects anonymous callers before processing',()=>{
 const {requireProductionUser}=require('../server/services/threads-output-access');
 const old=process.env.NODE_ENV;process.env.NODE_ENV='production';
 try{
  for(const method of ['POST','PUT','PATCH','DELETE'])assert.equal(run(requireProductionUser,{method}).code,401);
  assert.ok(run(requireProductionUser,{user:{userId:'owner-a'}}).passed);
  assert.ok(run(requireProductionUser,{method:'GET'}).passed);
  process.env.NODE_ENV='development';assert.ok(run(requireProductionUser).passed);
 }finally{if(old===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=old}
});
