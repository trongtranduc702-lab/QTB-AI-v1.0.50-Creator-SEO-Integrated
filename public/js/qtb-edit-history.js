/* Bounded, project-scoped snapshots. Stored drafts never include media bytes. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.QTBEditHistory=factory()})(typeof window==='undefined'?globalThis:window,()=>{
'use strict';
const copy=x=>JSON.parse(JSON.stringify(x));
function create(limit=40){let rows=[],at=-1;return {
 push(value){const raw=JSON.stringify(value);if(rows[at]===raw)return false;rows=rows.slice(0,at+1);rows.push(raw);if(rows.length>limit)rows.shift();at=rows.length-1;return true},
 undo(){return at>0?JSON.parse(rows[--at]):null},redo(){return at<rows.length-1?JSON.parse(rows[++at]):null},
 canUndo:()=>at>0,canRedo:()=>at<rows.length-1,
 reset(value){rows=[JSON.stringify(copy(value))];at=0}
}}
function read(storage,key){try{const d=JSON.parse(storage.getItem(key));return d?.version===1&&d.values&&typeof d.values==='object'&&(!d.values.smartScenePlan||Array.isArray(d.values.smartScenePlan.scenes))?d:null}catch{return null}}
function write(storage,key,values){try{storage.setItem(key,JSON.stringify({version:1,savedAt:Date.now(),values}));return true}catch{return false}}
return {create,read,write};
});
