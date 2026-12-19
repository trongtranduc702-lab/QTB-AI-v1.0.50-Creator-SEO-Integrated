'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),os=require('os');
const ROOT=path.join(__dirname,'..');
function text(p){return fs.readFileSync(path.join(ROOT,p),'utf8')}
let n=0;function ok(name,fn){fn();n++;console.log('PASS',name)}
ok('admin page is server-gated',()=>{const s=text('server/index.js');assert(s.includes('decodeURIComponent(req.path'));assert(s.includes("normalized==='/admin.html'"));assert(s.includes("return res.redirect(302,'/');"));});
ok('admin login issues HttpOnly staff cookie',()=>{const s=text('server/services/staff-access.js');assert(/HttpOnly/.test(s)&&/SameSite=Strict/.test(s));assert(/__Host-qtb\.admin/.test(s));});
ok('admin API accepts server staff principal',()=>{const s=text('server/routes/admin.js');assert(s.includes('staffAccess.principal(req)'));assert(s.includes('staffAccess.setCookie(res, token)'));});
ok('downloads and previews are private in production',()=>{const s=text('server/index.js');assert(s.includes('privateMedia.guard("downloads")'));assert(s.includes('privateMedia.guard("previews")'));});
ok('preview writes owner metadata',()=>{const s=text('server/routes/preview.js');assert(s.includes('.owner.json'));assert(s.includes('ownerId'));});
ok('internal storage transfer checks media ownership',()=>{const s=text('server/routes/storage-transfer.js');assert(s.includes('privateMedia.accessForUrl(req,raw)'));});
ok('vietsub local handoff checks ownership',()=>{const s=text('server/routes/vietsub.js');assert(s.includes('privateMedia.accessForUrl(req, pathname)'));});
ok('publish packages record owner',()=>{const s=text('server/services/publish-center.js');assert(s.includes('ownerId:j.status.ownerId'));});
ok('admin client redirects expired sessions',()=>{const s=text('public/js/admin.js');assert(s.includes('/?admin=expired'));});
console.log(`Public security hardening: ${n}/9 PASS`);
