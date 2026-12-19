const crypto = require('crypto');
const { readDB, writeDB, getUser } = require('../data/db');

const ROLE_RANK = Object.freeze({ viewer: 1, editor: 2, admin: 3, owner: 4 });
const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LOCK_TTL_MS = 2 * 60 * 1000;

function now(){ return new Date().toISOString(); }
function id(prefix){ return `${prefix}_${crypto.randomBytes(10).toString('hex')}`; }
function clean(v,n=120){ return String(v||'').replace(/[\r\n\t]/g,' ').trim().slice(0,n); }
function normalizeEmail(v){ return clean(v,240).toLowerCase(); }
function safeRole(v){ return ROLE_RANK[v] ? v : 'viewer'; }
function ensure(db){
  if (!db.workspaces || typeof db.workspaces !== 'object' || Array.isArray(db.workspaces)) db.workspaces = {};
  for (const k of ['workspaceInvites','workspaceActivity','workspaceComments','workspaceLocks','workspaceTemplates','apiKeys','webhooks','webhookDeliveries','projectShares','workspaceProjectReviews']) {
    if (!Array.isArray(db[k])) db[k] = [];
  }
  return db;
}
function currentUserId(req){
  const auth = req && req.user && req.user.userId ? String(req.user.userId) : '';
  if (auth) return auth;
  if (process.env.NODE_ENV !== 'production') return clean(req?.headers?.['x-qtb-user'] || req?.query?.userId || req?.body?.userId || 'demo_user',100) || 'demo_user';
  return '';
}
function publicWorkspace(ws, userId){
  const role = ws?.members?.[userId]?.role || null;
  return { id:ws.id, name:ws.name, slug:ws.slug, createdAt:ws.createdAt, updatedAt:ws.updatedAt, ownerId:ws.ownerId, role, memberCount:Object.keys(ws.members||{}).length, quota:ws.quota||defaultQuota() };
}
function defaultQuota(){ return { projects:100, members:25, templates:100, apiKeys:20, webhooks:20, monthlyApiCalls:100000 }; }
function slugify(name){ const base=String(name||'workspace').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,48)||'workspace'; return `${base}-${crypto.randomBytes(2).toString('hex')}`; }
function activity(db,workspaceId,userId,type,meta={}){ ensure(db); db.workspaceActivity.unshift({id:id('act'),workspaceId,userId:userId||null,type,meta,at:now()}); if(db.workspaceActivity.length>5000) db.workspaceActivity.length=5000; }
function requireWorkspace(db,workspaceId){ ensure(db); const ws=db.workspaces[String(workspaceId||'')]; if(!ws) { const e=new Error('Không tìm thấy workspace.'); e.status=404; throw e; } return ws; }
function membership(db,workspaceId,userId){ const ws=requireWorkspace(db,workspaceId); return ws.members?.[userId] || null; }
function assertRole(db,workspaceId,userId,minRole='viewer'){
  const ws=requireWorkspace(db,workspaceId); const member=ws.members?.[userId];
  if(!member || ROLE_RANK[member.role] < ROLE_RANK[minRole]) { const e=new Error('Bạn không có quyền thực hiện thao tác này.'); e.status=403; throw e; }
  return {ws,member};
}
function createWorkspace(userId,name){ const db=ensure(readDB()); const user=getUser(db,userId); const wid=id('ws'); const t=now(); const ws={id:wid,name:clean(name)||'Workspace của tôi',slug:slugify(name),ownerId:userId,createdAt:t,updatedAt:t,quota:defaultQuota(),members:{[userId]:{role:'owner',joinedAt:t,name:user.name||userId,email:user.email||''}}}; db.workspaces[wid]=ws; activity(db,wid,userId,'workspace.created',{name:ws.name}); writeDB(db); return publicWorkspace(ws,userId); }
function listWorkspaces(userId){ const db=ensure(readDB()); return Object.values(db.workspaces).filter(ws=>ws.members?.[userId]).map(ws=>publicWorkspace(ws,userId)).sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))); }

function renameWorkspace(userId,workspaceId,name){const db=ensure(readDB());const {ws}=assertRole(db,workspaceId,userId,'admin');const next=clean(name,100);if(!next){const e=new Error('Tên workspace không hợp lệ.');e.status=400;throw e;}ws.name=next;ws.updatedAt=now();activity(db,workspaceId,userId,'workspace.renamed',{name:next});writeDB(db);return publicWorkspace(ws,userId);}
function deleteWorkspace(userId,workspaceId){const db=ensure(readDB());const {ws}=assertRole(db,workspaceId,userId,'owner');delete db.workspaces[workspaceId];for(const key of ['workspaceInvites','workspaceActivity','workspaceComments','workspaceLocks','workspaceTemplates','apiKeys','webhooks','webhookDeliveries','projectShares','workspaceProjectReviews','workspaceSocialMetrics','templateVersions','apiRequestLog','marketplacePublishers','marketplaceInstallations','collaborationPresence','collaborationRevisions','collaborationEvents']){if(Array.isArray(db[key]))db[key]=db[key].filter(x=>x.workspaceId!==workspaceId);}writeDB(db);return {id:workspaceId,name:ws.name};}
function revokeInvite(userId,workspaceId,inviteId){const db=ensure(readDB());assertRole(db,workspaceId,userId,'admin');const inv=db.workspaceInvites.find(x=>x.id===inviteId&&x.workspaceId===workspaceId);if(!inv){const e=new Error('Không tìm thấy lời mời.');e.status=404;throw e;}inv.status='revoked';inv.revokedAt=now();activity(db,workspaceId,userId,'member.invite_revoked',{inviteId,email:inv.email});writeDB(db);return inv;}

function invite(userId,workspaceId,email,role='viewer'){
  const db=ensure(readDB()); const {ws}=assertRole(db,workspaceId,userId,'admin'); const pendingInvites=db.workspaceInvites.filter(x=>x.workspaceId===workspaceId&&x.status==='pending').length; if(Object.keys(ws.members||{}).length+pendingInvites>=Number(ws.quota?.members||25)){const e=new Error('Workspace đã đạt giới hạn thành viên/lời mời.');e.status=409;throw e;} const mail=normalizeEmail(email); if(!mail) { const e=new Error('Email không hợp lệ.'); e.status=400; throw e; }
  if(Object.values(ws.members||{}).some(m=>normalizeEmail(m.email)===mail)) { const e=new Error('Email này đã là thành viên workspace.'); e.status=409; throw e; }
  const existing=db.workspaceInvites.find(x=>x.workspaceId===workspaceId&&x.email===mail&&x.status==='pending'); if(existing){ existing.role=safeRole(role); existing.expiresAt=new Date(Date.now()+INVITE_TTL_MS).toISOString(); existing.updatedAt=now(); writeDB(db); return existing; }
  const row={id:id('inv'),token:crypto.randomBytes(24).toString('base64url'),workspaceId,email:mail,role:safeRole(role),invitedBy:userId,status:'pending',createdAt:now(),expiresAt:new Date(Date.now()+INVITE_TTL_MS).toISOString()}; db.workspaceInvites.push(row);
  db.notificationOutbox.push({id:id('mail'),channel:'email',to:mail,type:'workspace_invite',title:`Lời mời tham gia ${ws.name}`,message:`Bạn được mời tham gia workspace ${ws.name} với vai trò ${row.role}.`,actionUrl:`/workspace.html?invite=${encodeURIComponent(row.token)}`,status:'pending',attempts:0,createdAt:now()});
  activity(db,workspaceId,userId,'member.invited',{email:mail,role:row.role}); writeDB(db); return row;
}
function acceptInvite(userId,token){ const db=ensure(readDB()); const inv=db.workspaceInvites.find(x=>x.token===String(token||'')&&x.status==='pending'); if(!inv){ const e=new Error('Lời mời không tồn tại hoặc đã dùng.'); e.status=404; throw e; } if(Date.parse(inv.expiresAt)<Date.now()){inv.status='expired';writeDB(db);const e=new Error('Lời mời đã hết hạn.');e.status=410;throw e;} const user=getUser(db,userId); if(inv.email && user.email && normalizeEmail(user.email)!==inv.email && process.env.NODE_ENV==='production'){const e=new Error('Lời mời này dành cho email khác.');e.status=403;throw e;} const ws=requireWorkspace(db,inv.workspaceId); ws.members[userId]={role:inv.role,joinedAt:now(),name:user.name||userId,email:user.email||inv.email}; ws.updatedAt=now(); inv.status='accepted'; inv.acceptedAt=now(); inv.acceptedBy=userId; activity(db,ws.id,userId,'member.joined',{role:inv.role}); writeDB(db); return publicWorkspace(ws,userId); }
function updateMember(actorId,workspaceId,targetId,role){ const db=ensure(readDB()); const {ws}=assertRole(db,workspaceId,actorId,'admin'); if(targetId===ws.ownerId){const e=new Error('Không thể đổi vai trò Owner bằng thao tác này.');e.status=400;throw e;} if(!ws.members[targetId]){const e=new Error('Không tìm thấy thành viên.');e.status=404;throw e;} ws.members[targetId].role=safeRole(role); ws.updatedAt=now(); activity(db,workspaceId,actorId,'member.role_changed',{targetId,role:ws.members[targetId].role}); writeDB(db); return ws.members[targetId]; }
function removeMember(actorId,workspaceId,targetId){ const db=ensure(readDB()); const {ws}=assertRole(db,workspaceId,actorId,'admin'); if(targetId===ws.ownerId){const e=new Error('Không thể xóa Owner khỏi workspace.');e.status=400;throw e;} if(!ws.members[targetId]){const e=new Error('Không tìm thấy thành viên.');e.status=404;throw e;} delete ws.members[targetId]; ws.updatedAt=now(); activity(db,workspaceId,actorId,'member.removed',{targetId}); writeDB(db); return true; }
function transferOwner(actorId,workspaceId,targetId){ const db=ensure(readDB()); const {ws}=assertRole(db,workspaceId,actorId,'owner'); if(!ws.members[targetId]){const e=new Error('Người nhận phải là thành viên workspace.');e.status=400;throw e;} ws.members[actorId].role='admin'; ws.members[targetId].role='owner'; ws.ownerId=targetId; ws.updatedAt=now(); activity(db,workspaceId,actorId,'workspace.owner_transferred',{targetId}); writeDB(db); return publicWorkspace(ws,targetId); }
function comments(workspaceId,projectId,sceneId){ const db=ensure(readDB()); return db.workspaceComments.filter(x=>x.workspaceId===workspaceId&&(!projectId||x.projectId===projectId)&&(!sceneId||x.sceneId===sceneId)&&!x.deletedAt).sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt))); }
function addComment(userId,workspaceId,projectId,sceneId,text,parentId=null){ const db=ensure(readDB()); assertRole(db,workspaceId,userId,'viewer'); const body=clean(text,2000); if(!body){const e=new Error('Bình luận trống.');e.status=400;throw e;} const row={id:id('cmt'),workspaceId,projectId:clean(projectId,100)||null,sceneId:clean(sceneId,100)||null,parentId:clean(parentId,100)||null,userId,text:body,createdAt:now(),updatedAt:now(),resolvedAt:null,deletedAt:null}; db.workspaceComments.push(row); activity(db,workspaceId,userId,'comment.created',{commentId:row.id,projectId:row.projectId,sceneId:row.sceneId}); writeDB(db); return row; }
function setCommentState(userId,workspaceId,commentId,action){ const db=ensure(readDB()); assertRole(db,workspaceId,userId,'viewer'); const row=db.workspaceComments.find(x=>x.id===commentId&&x.workspaceId===workspaceId); if(!row){const e=new Error('Không tìm thấy bình luận.');e.status=404;throw e;} if(action==='resolve')row.resolvedAt=now(); else if(action==='reopen')row.resolvedAt=null; else if(action==='delete'){ if(row.userId!==userId && ROLE_RANK[membership(db,workspaceId,userId)?.role||'viewer']<ROLE_RANK.admin){const e=new Error('Không có quyền xóa bình luận này.');e.status=403;throw e;} row.deletedAt=now(); } row.updatedAt=now(); activity(db,workspaceId,userId,`comment.${action}`,{commentId}); writeDB(db); return row; }
function lockKey(workspaceId,projectId,sceneId){ return `${workspaceId}:${projectId||''}:${sceneId||'*'}`; }
function acquireLock(userId,workspaceId,projectId,sceneId){ const db=ensure(readDB()); assertRole(db,workspaceId,userId,'editor'); const key=lockKey(workspaceId,projectId,sceneId); db.workspaceLocks=db.workspaceLocks.filter(x=>Date.parse(x.expiresAt)>Date.now()); const existing=db.workspaceLocks.find(x=>x.key===key); if(existing&&existing.userId!==userId){const e=new Error('Project/scene đang được người khác chỉnh sửa.');e.status=409;e.lock=existing;throw e;} const row=existing||{id:id('lock'),key,workspaceId,projectId,sceneId,userId,createdAt:now()}; row.expiresAt=new Date(Date.now()+LOCK_TTL_MS).toISOString(); row.updatedAt=now(); if(!existing)db.workspaceLocks.push(row); writeDB(db); return row; }
function releaseLock(userId,workspaceId,projectId,sceneId){ const db=ensure(readDB()); const key=lockKey(workspaceId,projectId,sceneId); const before=db.workspaceLocks.length; db.workspaceLocks=db.workspaceLocks.filter(x=>!(x.key===key&&(x.userId===userId||ROLE_RANK[membership(db,workspaceId,userId)?.role||'viewer']>=ROLE_RANK.admin))); if(before!==db.workspaceLocks.length)writeDB(db); return before-db.workspaceLocks.length; }
function activityFeed(userId,workspaceId,limit=100){ const db=ensure(readDB()); assertRole(db,workspaceId,userId,'viewer'); return db.workspaceActivity.filter(x=>x.workspaceId===workspaceId).slice(0,Math.max(1,Math.min(300,Number(limit)||100))); }
function workspaceDetail(userId,workspaceId){ const db=ensure(readDB()); const {ws}=assertRole(db,workspaceId,userId,'viewer'); const members=Object.entries(ws.members||{}).map(([userId,m])=>({userId,...m})); const invites=db.workspaceInvites.filter(x=>x.workspaceId===workspaceId&&x.status==='pending').map(({token,...x})=>x); return {...publicWorkspace(ws,userId),members,invites}; }
function shareProject(userId,workspaceId,projectId,permission='editor'){ const db=ensure(readDB()); assertRole(db,workspaceId,userId,'editor'); const p=clean(projectId,100); const ws=requireWorkspace(db,workspaceId); const uniqueProjects=new Set(db.projectShares.filter(x=>x.workspaceId===workspaceId).map(x=>x.projectId)); if(!uniqueProjects.has(p)&&uniqueProjects.size>=Number(ws.quota?.projects||100)){const e=new Error('Workspace đã đạt giới hạn project.');e.status=409;throw e;} if(!p){const e=new Error('Project ID không hợp lệ.');e.status=400;throw e;} let row=db.projectShares.find(x=>x.workspaceId===workspaceId&&x.projectId===p); if(!row){row={id:id('share'),workspaceId,projectId:p,permission:safeRole(permission)==='viewer'?'viewer':'editor',sharedBy:userId,createdAt:now()};db.projectShares.push(row);} else {row.permission=safeRole(permission)==='viewer'?'viewer':'editor';row.updatedAt=now();} activity(db,workspaceId,userId,'project.shared',{projectId:p,permission:row.permission}); writeDB(db); return row; }
function unshareProject(userId,workspaceId,projectId){ const db=ensure(readDB()); assertRole(db,workspaceId,userId,'editor'); const before=db.projectShares.length; db.projectShares=db.projectShares.filter(x=>!(x.workspaceId===workspaceId&&x.projectId===projectId)); if(before!==db.projectShares.length){activity(db,workspaceId,userId,'project.unshared',{projectId});writeDB(db);} return before-db.projectShares.length; }

function projectReview(userId,workspaceId,projectId){
  const db=ensure(readDB()); assertRole(db,workspaceId,userId,'viewer'); const pid=clean(projectId,100);
  let row=db.workspaceProjectReviews.find(x=>x.workspaceId===workspaceId&&x.projectId===pid);
  if(!row) row={workspaceId,projectId:pid,status:'draft',submittedAt:null,submittedBy:null,decidedAt:null,decidedBy:null,note:'',updatedAt:null};
  return {...row};
}
function setProjectReview(userId,workspaceId,projectId,status,note=''){
  const db=ensure(readDB()); const {member}=assertRole(db,workspaceId,userId,'editor'); const pid=clean(projectId,100);
  const allowed=new Set(['draft','in_review','changes_requested','approved']); status=String(status||'').trim(); if(!allowed.has(status)){const e=new Error('Trạng thái review không hợp lệ.');e.status=400;throw e;}
  if(['approved','changes_requested'].includes(status) && ROLE_RANK[member.role] < ROLE_RANK.admin){const e=new Error('Chỉ Admin/Owner mới có thể approve hoặc yêu cầu chỉnh sửa.');e.status=403;throw e;}
  let row=db.workspaceProjectReviews.find(x=>x.workspaceId===workspaceId&&x.projectId===pid);
  if(!row){row={id:id('review'),workspaceId,projectId:pid,createdAt:now()};db.workspaceProjectReviews.push(row);}
  row.status=status;row.note=clean(note,1200);row.updatedAt=now();
  if(status==='in_review'){row.submittedAt=now();row.submittedBy=userId;row.decidedAt=null;row.decidedBy=null;}
  if(['approved','changes_requested'].includes(status)){row.decidedAt=now();row.decidedBy=userId;}
  if(status==='draft'){row.submittedAt=null;row.submittedBy=null;row.decidedAt=null;row.decidedBy=null;}
  activity(db,workspaceId,userId,`project.review.${status}`,{projectId:pid,note:row.note});writeDB(db);return {...row};
}
function canAccessProject(userId,projectId,minRole='viewer'){ const db=ensure(readDB()); const shares=db.projectShares.filter(x=>x.projectId===projectId); if(!shares.length) return process.env.NODE_ENV!=='production'; for(const s of shares){const m=membership(db,s.workspaceId,userId);if(m&&ROLE_RANK[m.role]>=ROLE_RANK[minRole]&&ROLE_RANK[s.permission||'editor']>=ROLE_RANK[minRole])return true;} return false; }
function purgeProjectShares(actorId,projectId){const db=ensure(readDB());const pid=clean(projectId,100);const removed=(db.projectShares||[]).filter(x=>x.projectId===pid);if(!removed.length)return 0;db.projectShares=db.projectShares.filter(x=>x.projectId!==pid);for(const wid of new Set(removed.map(x=>x.workspaceId))){if(db.workspaces?.[wid]?.members?.[actorId])activity(db,wid,actorId,'project.deleted',{projectId:pid});}writeDB(db);return removed.length;}
module.exports={activity,renameWorkspace,deleteWorkspace,revokeInvite,ROLE_RANK,ensure,currentUserId,createWorkspace,listWorkspaces,workspaceDetail,invite,acceptInvite,updateMember,removeMember,transferOwner,activityFeed,comments,addComment,setCommentState,acquireLock,releaseLock,shareProject,unshareProject,projectReview,setProjectReview,canAccessProject,purgeProjectShares,assertRole,requireWorkspace,publicWorkspace,defaultQuota,clean,id,now};
