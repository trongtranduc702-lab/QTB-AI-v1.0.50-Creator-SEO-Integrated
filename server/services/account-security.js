const crypto = require('crypto');
const { getUser } = require('../data/db');

const TOKEN_TTL = { verify: 24*60*60*1000, reset: 30*60*1000 };
function now(){ return new Date().toISOString(); }
function normalizeEmail(v){ return String(v||'').trim().toLowerCase(); }
function validEmail(v){ return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(normalizeEmail(v)); }
function passwordOk(v){ const s=String(v||''); return s.length>=10 && s.length<=200; }
function hashToken(token){ return crypto.createHash('sha256').update(String(token)).digest('hex'); }
function hashPassword(password, salt=crypto.randomBytes(16).toString('hex')){
  const digest=crypto.scryptSync(String(password),salt,64).toString('hex');
  return `scrypt$${salt}$${digest}`;
}
function verifyPassword(password, stored){
  try{
    const [alg,salt,hex]=String(stored||'').split('$'); if(alg!=='scrypt'||!salt||!hex) return false;
    const got=crypto.scryptSync(String(password),salt,64); const want=Buffer.from(hex,'hex');
    return want.length===got.length && crypto.timingSafeEqual(want,got);
  }catch{return false;}
}
function ensureAccount(db){
  db.accountTokens=Array.isArray(db.accountTokens)?db.accountTokens:[];
  db.securityEvents=Array.isArray(db.securityEvents)?db.securityEvents:[];
  db.notificationOutbox=Array.isArray(db.notificationOutbox)?db.notificationOutbox:[];
}
function localUserId(email){ return 'local_'+crypto.createHash('sha256').update(normalizeEmail(email)).digest('hex').slice(0,24); }
function findUserByEmail(db,email){ const e=normalizeEmail(email); return Object.entries(db.users||{}).find(([,u])=>normalizeEmail(u&&u.email)===e)||null; }
function publicUser(userId,u){ return {userId,name:u.name||'Người dùng',email:u.email||'',avatar:u.avatar||'',emailVerified:!!u.emailVerifiedAt,loginType:u.loginType||'local'}; }
function issueToken(db,userId,type){
  ensureAccount(db); const ttl=TOKEN_TTL[type]||30*60*1000; const raw=crypto.randomBytes(32).toString('base64url');
  db.accountTokens=db.accountTokens.filter(t=>!(t.userId===userId&&t.type===type&&!t.usedAt));
  db.accountTokens.push({id:'tok_'+crypto.randomBytes(8).toString('hex'),userId,type,tokenHash:hashToken(raw),createdAt:now(),expiresAt:new Date(Date.now()+ttl).toISOString(),usedAt:null});
  return raw;
}
function consumeToken(db,raw,type){
  ensureAccount(db); const h=hashToken(raw); const row=db.accountTokens.find(t=>t.type===type&&t.tokenHash===h&&!t.usedAt);
  if(!row||new Date(row.expiresAt).getTime()<Date.now()) return null; row.usedAt=now(); return row;
}
function enqueueEmail(db,{userId,to,type,title,message,actionUrl,metadata}){
  ensureAccount(db); if(!validEmail(to)) return null;
  const key=`${type}:${userId||normalizeEmail(to)}:${crypto.randomBytes(8).toString('hex')}`;
  const row={id:'out_'+crypto.randomBytes(8).toString('hex'),key,userId:userId||null,channel:'email',to:normalizeEmail(to),type,title:String(title||'QTB.AI'),message:String(message||''),actionUrl:actionUrl||null,metadata:metadata||null,status:'pending',attempts:0,createdAt:now()};
  db.notificationOutbox.push(row); return row;
}
function baseUrl(){ return String(process.env.APP_BASE_URL||`http://localhost:${process.env.PORT||3000}`).replace(/\/$/,''); }
function queueVerification(db,userId,user){ const raw=issueToken(db,userId,'verify'); enqueueEmail(db,{userId,to:user.email,type:'verify_email',title:'Xác minh email QTB.AI',message:'Xác minh email để bảo vệ tài khoản và nhận cảnh báo bảo mật.',actionUrl:`${baseUrl()}/account.html?verify=${encodeURIComponent(raw)}`}); return raw; }
function queuePasswordReset(db,userId,user){ const raw=issueToken(db,userId,'reset'); enqueueEmail(db,{userId,to:user.email,type:'password_reset',title:'Đặt lại mật khẩu QTB.AI',message:'Yêu cầu đặt lại mật khẩu của bạn. Liên kết chỉ dùng một lần và hết hạn sau 30 phút.',actionUrl:`${baseUrl()}/reset-password.html?token=${encodeURIComponent(raw)}`}); return raw; }
function sessionDevice(ua=''){ const s=String(ua); return {device:/iPhone|iPad|iPod/i.test(s)?'iPhone / iPad':/Android/i.test(s)?'Android':/Windows/i.test(s)?'Windows':/Macintosh|Mac OS X/i.test(s)?'Mac':'Thiết bị khác',browser:/Edg\//.test(s)?'Edge':/Chrome\//.test(s)?'Chrome':/Safari\//.test(s)?'Safari':/Firefox\//.test(s)?'Firefox':'Trình duyệt'}; }
function deviceHash(ua=''){ return crypto.createHash('sha256').update(String(ua)).digest('hex').slice(0,20); }
function recordLoginSecurity(db,userId,user,req){
  ensureAccount(db); const ua=String(req.headers['user-agent']||''); const h=deviceHash(ua); const d=sessionDevice(ua);
  user.knownDevices=Array.isArray(user.knownDevices)?user.knownDevices:[];
  const known=user.knownDevices.some(x=>x.hash===h); if(!known) user.knownDevices.push({hash:h,...d,firstSeenAt:now()});
  user.knownDevices=user.knownDevices.slice(-12);
  db.securityEvents.push({id:'sec_'+crypto.randomBytes(8).toString('hex'),userId,type:known?'login':'new_device_login',device:d.device,browser:d.browser,at:now()});
  db.securityEvents=db.securityEvents.slice(-10000);
  if(!known && user.email && user.emailVerifiedAt && user.knownDevices.length>1){ enqueueEmail(db,{userId,to:user.email,type:'security_alert',title:'Đăng nhập trên thiết bị mới',message:`QTB.AI vừa ghi nhận đăng nhập mới từ ${d.browser} trên ${d.device}. Nếu không phải bạn, hãy đăng xuất các thiết bị khác trong Security Center.`,actionUrl:`${baseUrl()}/account.html`}); }
  return {known,...d};
}
module.exports={normalizeEmail,validEmail,passwordOk,hashPassword,verifyPassword,ensureAccount,localUserId,findUserByEmail,publicUser,issueToken,consumeToken,enqueueEmail,queueVerification,queuePasswordReset,recordLoginSecurity,sessionDevice};
