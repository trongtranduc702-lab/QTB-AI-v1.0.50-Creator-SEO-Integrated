'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), {EventEmitter}=require('node:events');
const source=fs.readFileSync(require('node:path').join(__dirname,'../public/js/qtb-support.js'),'utf8');
function boot(fetch){
 const handlers={}, nodes={};
 function node(){return {textContent:'',value:'',focus(){this.focused=true},select(){this.selected=true}};}
 const panel={querySelector(s){return nodes[s]||(nodes[s]=node())}};
 const w={fetch,navigator:{onLine:true,clipboard:{writeText:async()=>{throw Error('denied')}}},location:{href:'https://qtb.test/video60.html?token=SECRET',origin:'https://qtb.test',pathname:'/video60.html'},document:{readyState:'complete',body:{appendChild(){}},createElement(){return panel}},addEventListener(n,f){handlers[n]=f}};
 vm.runInNewContext(source,{window:w,URL});
 return {w,nodes,handlers,report:()=>JSON.parse(w.QTBSupport.report())};
}
test('failed HTTP response preserved, body untouched, request correlated and secrets omitted',async()=>{
 const response={status:500,headers:{get:()=> 'request-123456'},json(){throw Error('body must remain unread')}};
 let calls=0;const x=boot(async()=>{calls++;return response});
 assert.equal(await x.w.fetch('/api/video60/SECRET?key=SECRET',{method:'POST',body:'SECRET'}),response);
 assert.equal(calls,1);assert.equal(x.report().errors[0].requestId,'request-123456');
 assert.equal(x.report().errors[0].endpoint,'/api/video60/…');assert.ok(!JSON.stringify(x.report()).includes('SECRET'));
});
test('network rejection unchanged; intentional abort and foreign requests ignored',async()=>{
 const err=Error('SECRET');const x=boot(async()=>{throw err});
 await assert.rejects(x.w.fetch('/api/jobs'),e=>e===err);assert.equal(x.report().errors[0].code,'NETWORK');
 await assert.rejects(x.w.fetch('https://other.test/api/jobs'));assert.equal(x.report().errors.length,1);
 const y=boot(async()=>{throw Object.assign(Error(),{name:'AbortError'})});await assert.rejects(y.w.fetch('/api/jobs'));assert.equal(y.report().errors.length,0);
});
test('success ignored, ring bounded, errors and workflow export only fixed fields',async()=>{
 const x=boot(async()=>({status:200}));await x.w.fetch('/api/jobs');assert.equal(x.report().errors.length,0);
 x.handlers['qtb:workflow']({detail:{type:'uploading',error:'SECRET'}});
 for(let i=0;i<25;i++)x.handlers.error({message:'SECRET',filename:'https://qtb.test/js/qtb-qubi-guide.js?key=SECRET',lineno:17,colno:2,target:x.w});
 const r=x.report();assert.equal(r.errors.length,20);assert.equal(r.errors[0].step,'uploading');assert.equal(r.errors[0].file,'/js/qtb-qubi-guide.js');assert.ok(!JSON.stringify(r).includes('SECRET'));
 x.w.QTBSupport.clear();assert.equal(x.report().errors.length,0);
});
test('clipboard failure leaves report selected for manual copying; clear works',async()=>{
 const x=boot(async()=>({status:413,headers:{get:()=>null}}));await x.w.fetch('/api/jobs');
 await x.nodes['[data-copy]'].onclick();assert.ok(x.nodes.textarea.selected);assert.match(x.nodes['[role="status"]'].textContent,/Chạm giữ/);
 x.nodes['[data-clear]'].onclick();assert.equal(x.report().errors.length,0);
});
test('server failures including explicit status responses get matching trace without request data',()=>{
 const {createTrace}=require('../server/services/support-trace');const rows=[];let next=0;
 const res=new EventEmitter();res.statusCode=422;
 createTrace((...args)=>rows.push(args))({requestId:'request-123456',method:'POST',route:{path:'/jobs/:id'},url:'/jobs/SECRET',body:{key:'SECRET'}},res,()=>next++);
 res.emit('finish');assert.equal(next,1);assert.equal(rows[0][2].requestId,'request-123456');assert.equal(rows[0][2].route,'/jobs/:id');assert.ok(!JSON.stringify(rows).includes('SECRET'));
});
test('successful server requests are quiet and logging failures do not throw',()=>{
 const {createTrace}=require('../server/services/support-trace');const res=new EventEmitter();res.statusCode=200;let calls=0;
 createTrace(()=>{calls++;throw Error('disk full')})({},res,()=>{});res.emit('finish');assert.equal(calls,0);res.statusCode=503;assert.doesNotThrow(()=>res.emit('finish'));assert.equal(calls,1);
});
