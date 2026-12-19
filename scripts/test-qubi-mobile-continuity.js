'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {choose}=require('../public/js/qtb-qubi-placement');
const {create}=require('../public/js/qtb-qubi-continuity');
for(const [width,height,oy] of [[320,568,0],[390,844,0],[844,390,0],[390,350,150]])test(`geometry ${width}x${height} offset ${oy}`,()=>{
 const p=choose({width,height,oy,current:{x:width-48,y:oy+height*.55},obstacles:[{left:width-100,right:width,top:oy,bottom:oy+height}],size:84});
 assert.equal(p.blocked,false);assert.ok(p.x>=54&&p.x<=width-54);assert.ok(p.y>=oy+54&&p.y<=oy+height-54);
});
test('full overlay reports no free position for collapsed fallback',()=>{assert.equal(choose({width:320,height:568,current:{x:200,y:300},obstacles:[{left:0,top:0,right:320,bottom:568}]}).blocked,true)});
test('unobstructed position stays stationary',()=>{const p=choose({width:390,height:844,current:{x:180,y:400}});assert.equal(p.x,180);assert.equal(p.y,400)});
function storage(){const m=new Map();return{getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}}
test('cross-page state is shown only after matching authenticated row',()=>{const st=storage(),a=create(st,()=>10);a.track('creator','job1');assert.equal(a.sync('u1',[]),null);assert.equal(a.sync('u1',[{kind:'creator',id:'job1',status:'running'}]).status,'running');const b=create(st,()=>20);assert.equal(b.sync('u1',[]),null);assert.equal(b.sync('u1',[{kind:'creator',id:'job1',status:'done'}]).status,'done')});
test('other accounts and same id different kind cannot restore',()=>{const st=storage(),a=create(st,()=>10);a.track('creator','1');a.sync('u1',[{kind:'creator',id:'1',status:'running'}]);assert.equal(create(st,()=>20).sync('u2',[{kind:'creator',id:'1',status:'done'}]),null);assert.equal(create(st,()=>20).sync('u1',[{kind:'vietsub',id:'1',status:'done'}]),null);a.sync('',[]);assert.equal(create(st,()=>20).sync('u1',[{kind:'creator',id:'1',status:'done'}]),null)});
test('expired memory is ignored',()=>{const st=storage(),a=create(st,()=>10);a.track('vietsub','1');a.sync('u1',[{kind:'vietsub',id:'1',status:'running'}]);assert.equal(create(st,()=>49*3600000).sync('u1',[{kind:'vietsub',id:'1',status:'done'}]),null)});

test('navigation immediately after tracking preserves identity but requires live validation',()=>{const st=storage(),a=create(st,()=>10);a.sync('u1',[]);a.track('creator','fast');const b=create(st,()=>20);assert.equal(b.sync('u1',[]),null);assert.equal(b.sync('u1',[{kind:'creator',id:'fast',status:'running'}]).jobId,'fast')});
