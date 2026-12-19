/** QTB.AI v2.39 — expiring staff token store with role metadata. */
const tokens = new Map();
function ttlMs(){ const h=Number(process.env.ADMIN_SESSION_HOURS||12); return (Number.isFinite(h)?Math.min(Math.max(h,1),72):12)*3600000; }
function cleanup(){ const now=Date.now(); for(const [t,row] of tokens) if(!row||row.expiresAt<=now) tokens.delete(t); }
function add(token, meta={}){ cleanup(); tokens.set(token,{expiresAt:Date.now()+ttlMs(),role:meta.role||'admin',username:String(meta.username||'admin'),permissions:Array.isArray(meta.permissions)?meta.permissions:[]}); return module.exports; }
function get(token){ cleanup(); const row=tokens.get(token); if(!row)return null; row.expiresAt=Date.now()+ttlMs(); return {...row}; }
function has(token){ return !!get(token); }
function remove(token){ return tokens.delete(token); }
function clear(){ tokens.clear(); }
module.exports={add,get,has,delete:remove,clear};
