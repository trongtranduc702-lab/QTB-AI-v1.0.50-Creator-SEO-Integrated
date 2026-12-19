'use strict';
const sessions = require('../routes/admin-sessions');
const googleAdmin = require('./admin-google-access');
function parseCookies(req){const out={};for(const part of String(req.headers?.cookie||'').split(';')){const i=part.indexOf('=');if(i<0)continue;const k=part.slice(0,i).trim(),v=part.slice(i+1).trim();if(k)out[k]=v;}return out;}
function cookieName(){return process.env.NODE_ENV==='production'?'__Host-qtb.admin':'qtb.admin';}
function tokenFromRequest(req){const auth=String(req.headers?.authorization||'');if(auth.startsWith('Bearer ')){const t=auth.slice(7).trim();if(t)return t;}return String(parseCookies(req)[cookieName()]||'');}
function principal(req){const g=googleAdmin.principal(req);if(g)return g;if(!googleAdmin.passwordLoginEnabled())return null;const t=tokenFromRequest(req);return t?sessions.get(t):null;}
function setCookie(res,token){const prod=process.env.NODE_ENV==='production';const h=Math.max(1,Math.min(72,Number(process.env.ADMIN_SESSION_HOURS||12)||12));res.append('Set-Cookie',`${cookieName()}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${h*3600}${prod?'; Secure':''}`);}
function clearCookie(res){const prod=process.env.NODE_ENV==='production';res.append('Set-Cookie',`${cookieName()}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${prod?'; Secure':''}`);}
module.exports={parseCookies,cookieName,tokenFromRequest,principal,setCookie,clearCookie,passwordLoginEnabled:googleAdmin.passwordLoginEnabled};
