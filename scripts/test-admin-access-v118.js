'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-admin-access-'));
process.env.DATA_DIR=dir;process.env.NODE_ENV='production';process.env.ADMIN_GOOGLE_EMAILS='admin.qa@gmail.com';process.env.ADMIN_GOOGLE_PASSWORD='qa-second-factor-password';process.env.ADMIN_PASSWORD_LOGIN_ENABLED='1';
const express=require('express'),app=express(),sessions=require('../server/routes/admin-sessions');
sessions.add('qa-support-token',{role:'support',username:'qa-support',permissions:['users.read','jobs.read']});
app.use((req,res,next)=>{if(req.headers['x-fixture-user']==='admin'){req.user={userId:'google_qa',email:'admin.qa@gmail.com'};req.session={adminSecondFactor:{email:'admin.qa@gmail.com',verifiedAt:Date.now()}}}if(req.headers['x-fixture-user']==='outsider')req.user={userId:'google_other',email:'outsider@gmail.com'};next()});
app.use('/api/admin',require('../server/routes/admin'));app.use('/api/jobs',require('../server/routes/jobs'));app.use('/api/download',require('../server/routes/download'));
test('Google admin can open dashboard, jobs and downloads; other roles remain restricted',async()=>{const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));const base='http://127.0.0.1:'+server.address().port;
 try{for(const url of ['/api/admin/dashboard','/api/jobs/admin/all','/api/download/admin/all']){
  assert.equal((await fetch(base+url,{headers:{'x-fixture-user':'admin'}})).status,200,url+' Google admin');
  assert.equal((await fetch(base+url)).status,401,url+' anonymous');
  assert.equal((await fetch(base+url,{headers:{'x-fixture-user':'outsider'}})).status,401,url+' unlisted Google user');
 }
 const headers={Authorization:'Bearer qa-support-token'};
 assert.equal((await fetch(base+'/api/admin/dashboard',{headers})).status,403);
 assert.equal((await fetch(base+'/api/download/admin/all',{headers})).status,403);
 assert.equal((await fetch(base+'/api/jobs/admin/all',{headers})).status,200);
 assert.equal((await fetch(base+'/api/jobs/nonexistent/admin-note',{method:'POST',headers})).status,403);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));fs.rmSync(dir,{recursive:true,force:true})}
});
