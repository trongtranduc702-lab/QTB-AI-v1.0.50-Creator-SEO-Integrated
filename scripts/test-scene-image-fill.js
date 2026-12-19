'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('vm'),fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.join(__dirname,'../public/js/qtb-scene-image-fill.js'),'utf8');
const serverSource=fs.readFileSync(path.join(__dirname,'../server/routes/jobs.js'),'utf8');
const {missing,canAttach}=require('../public/js/qtb-scene-image-fill');

test('user media, locked scenes and manual asset indices are preserved',()=>{
 for(const s of [{assetId:'mine'},{assetLocked:true},{useMedia:true},{assetIndex:0}])a.equal(missing(s),false);
 a.equal(missing({id:'x',assetIndex:-1}),true);
});

test('changed scene text, deleted scene and newly selected photo reject delayed results',()=>{
 const s={id:'s',text:'coffee'};a.equal(canAttach({...s},s),true);
 for(const current of [null,{...s,text:'tea'},{...s,assetId:'user'}])a.equal(canAttach(current,s),false);
});

function memoryStorage(seed){
 const map=seed||new Map();
 return {map,getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};
}

function boot(mode, shared={}){
 let scene={id:'s1',text:'coffee'},posts=0,uploads=0,attached=0,status='';
 const localStorage=shared.storage||memoryStorage();shared.storage=localStorage;
 const jobs=shared.jobs||(shared.jobs=new Map());
 const w={location:{href:'https://qtb.test/video60.html',origin:'https://qtb.test'},localStorage,document:{getElementById:()=>({value:'9:16'})},confirm:()=>true,QTBCreatorUnified:{projectId:'project1'},QTBCreatorSuite:{loadAssets:async()=>{}},QTBSmartSceneBuilder:{getPlan:()=>({scenes:[scene,{id:'s2',assetId:'user-image'}]}),imageStatus:t=>status=t,attachGenerated:(snapshot,id)=>{attached++;scene.assetId=id;return true}},fetch:async(url,init={})=>{
  const json=d=>({ok:true,json:async()=>d});
  if(String(url).startsWith('/api/jobs/scene-image-quote')){a.match(String(url),/quality=medium/);a.match(String(url),/ratio=9%3A16/);return json({coinCost:16,provider:'openai',model:'gpt-image-2',quality:'medium',ratio:'9:16',size:'1024x1536'});}
  if(url==='/api/jobs'){
    posts++;
    const requestKey=init.headers?.['X-Idempotency-Key'];
    a.ok(requestKey,'scene image request carries idempotency key');
    const payload=JSON.parse(init.body||'{}');a.equal(payload.quality,'medium','scene image defaults to medium');a.equal(payload.ratio,'9:16');a.equal(payload.maxCoinCost,16);
    if(jobs.has(requestKey))return json({job:jobs.get(requestKey),idempotentReplay:true});
    const job={id:'job'+(jobs.size+1),status:'done',outputUrl:'/outputs/image.png'};jobs.set(requestKey,job);
    if(mode==='network-once'&&!shared.failedOnce){shared.failedOnce=true;throw Error('network')}
    if(mode==='manual')scene.assetId='user-added';
    return json({job});
  }
  if(url==='https://qtb.test/outputs/image.png')return {ok:true,blob:async()=>new Blob(['image'],{type:'image/png'})};
  if(url==='/api/video60/creator-assets'){uploads++;return json({assets:[{id:'generated'}]})}
  throw Error('Unexpected request '+url);
 }};
 vm.runInNewContext(source,{window:w,URL,FormData,Blob,setTimeout,console,Math,Date});
 return {w,shared,stats:()=>({posts,uploads,attached,status,scene,jobs:jobs.size,stored:[...localStorage.map.entries()]})};
}

test('only missing scene generates; image imported and assigned',async()=>{
 const t=boot();await t.w.QTBSceneImageFill.run();a.equal(t.stats().posts,1);a.equal(t.stats().uploads,1);a.equal(t.stats().attached,1);a.equal(t.stats().stored.length,0);
});

test('image chosen during generation wins over AI response',async()=>{
 const t=boot('manual');await t.w.QTBSceneImageFill.run();a.equal(t.stats().attached,0);a.equal(t.stats().scene.assetId,'user-added');a.equal(t.stats().uploads,1);
});

test('lost response + reload reuses the same paid server job',async()=>{
 const shared={};
 const first=boot('network-once',shared);await first.w.QTBSceneImageFill.run();
 a.equal(first.stats().jobs,1);a.equal(first.stats().stored.length,1);
 const firstStored=first.stats().stored[0][1];
 const second=boot(undefined,shared);await second.w.QTBSceneImageFill.run();
 a.equal(second.stats().posts,1);a.equal(second.stats().jobs,1);a.equal(second.stats().attached,1);a.equal(second.stats().stored.length,0);
 a.equal(firstStored,shared.jobs.keys().next().value);
});

test('server route deduplicates matching idempotency keys before charging again',()=>{
 a.match(serverSource,/x-idempotency-key/);
 a.match(serverSource,/j\.clientRequestId === clientRequestId/);
 a.match(serverSource,/idempotentReplay:true/);
 a.match(serverSource,/IDEMPOTENCY_CONFLICT/);
 a.match(serverSource,/clientRequestId:\s+clientRequestId \|\| null/);
});
