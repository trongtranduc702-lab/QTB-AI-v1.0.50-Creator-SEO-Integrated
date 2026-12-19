#!/usr/bin/env node
'use strict';
const fs=require('fs');
const path=require('path');
const assert=require('assert');
const ROOT=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
process.env.NODE_ENV='production';
process.env.ADMIN_PASSWORD_LOGIN_ENABLED='0';
process.env.ADMIN_GOOGLE_EMAILS='owner.one@gmail.com, owner.two@gmail.com;OWNER.THREE@gmail.com';
process.env.ADMIN_GOOGLE_PASSWORD='qa-second-factor-password';
const gate=require('../server/services/admin-google-access');
const staff=require('../server/services/staff-access');
let pass=0;
function ok(name,fn){try{fn();pass++;console.log('PASS',name)}catch(e){console.error('FAIL',name,'-',e.message);process.exitCode=1;}}
ok('exactly three Gmail admins are parsed and normalized',()=>{
  assert.deepStrictEqual(gate.configuredEmails(),['owner.one@gmail.com','owner.two@gmail.com','owner.three@gmail.com']);
  assert.strictEqual(gate.isConfigured(),true);
});
ok('listed Google account must verify the second password before receiving admin principal',()=>{
  const req={user:{userId:'google_123',email:'OWNER.TWO@gmail.com'}};
  assert.strictEqual(gate.isAllowedRequest(req),true);
  assert.strictEqual(staff.principal(req),null);
  req.session={adminSecondFactor:{email:'owner.two@gmail.com',verifiedAt:Date.now()}};
  assert.strictEqual(gate.isPasswordVerified(req),true);
  const p=staff.principal(req);assert(p&&p.role==='admin'&&p.authType==='google'&&p.email==='owner.two@gmail.com');
});
ok('unlisted Google account is denied',()=>{
  assert.strictEqual(gate.isAllowedRequest({user:{userId:'google_999',email:'someone@gmail.com'}}),false);
  assert.strictEqual(staff.principal({user:{userId:'google_999',email:'someone@gmail.com'},headers:{}}),null);
});
ok('local account cannot impersonate an allowed Gmail',()=>{
  assert.strictEqual(gate.isAllowedRequest({user:{userId:'local_owner',email:'owner.one@gmail.com'}}),false);
});
ok('password admin path is disabled by default in production',()=>{
  assert.strictEqual(gate.passwordLoginEnabled(),false);
  assert.strictEqual(gate.passwordConfigured(),true);
});
ok('Home admin UI is hidden by default',()=>{
  const html=read('public/index.html');
  assert(html.includes('id="navAdminLink"')&&html.includes('id="homeAdminAccess"'));
  assert(/nav-dropdown-item hidden[^>]+id="navAdminLink"|id="navAdminLink"[^>]+hidden/.test(html));
  assert(/home-admin-access hidden[^>]+id="homeAdminAccess"|id="homeAdminAccess"[^>]+hidden/.test(html));
});
ok('Home admin UI trusts only server adminAccess boolean',()=>{
  const js=read('public/js/coin-topup.js');
  assert(js.includes('renderAdminAccess(data.adminAccess === true)'));
  assert(!js.includes('owner.one@gmail.com'));
});
ok('/auth/me exposes boolean only, never allowlist',()=>{
  const auth=read('server/routes/auth.js');
  assert(auth.includes('adminAccess: adminGoogle.isAllowedRequest(req)'));
  assert(!auth.includes('ADMIN_GOOGLE_EMAILS'));
});
ok('direct admin route sends unauthorized users Home',()=>{
  const server=read('server/index.js');
  assert(server.includes("adminGoogleAccess.isAllowedRequest(req)?'/admin-login.html?step=password':'/'))"));
  assert(server.includes("!staffAccess.passwordLoginEnabled() && !adminGoogleAccess.isAllowedRequest(req)"));
});
ok('production requires at least one admin Gmail account',()=>{
  const server=read('server/index.js');
  assert(server.includes('adminGoogleEmails.length < 1'));
});
ok('single listed Gmail is sufficient and retains the deny boundary',()=>{
  process.env.ADMIN_GOOGLE_EMAILS='owner.one@gmail.com';
  assert.strictEqual(gate.isConfigured(),true);
  assert.strictEqual(gate.isAllowedUser({userId:'google_123',email:'owner.one@gmail.com'}),true);
  assert.strictEqual(gate.isAllowedUser({userId:'google_456',email:'owner.two@gmail.com'}),false);
});
ok('empty and invalid lists grant nobody admin access',()=>{
  for(const value of ['', 'not-an-email', 'someone@example.com']) {
    process.env.ADMIN_GOOGLE_EMAILS=value;
    assert.strictEqual(gate.isConfigured(),false);
    assert.strictEqual(gate.isAllowedUser({userId:'google_123',email:'owner.one@gmail.com'}),false);
  }
});
console.log(`Admin Google gate: ${pass}/12 PASS`);
if(pass!==12)process.exitCode=1;
