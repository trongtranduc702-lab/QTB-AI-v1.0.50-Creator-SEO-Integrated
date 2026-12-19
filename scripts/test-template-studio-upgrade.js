'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const source=read('public/js/qtb-premium.js');
const norm=source.match(/const searchText=.*?;\n/)[0];
test('search supports accentless Vietnamese, mixed case and combined topic/tone filters',()=>{
 const nodes={'#templateSearch':{value:'GIAO duc'},'#templateTone':{value:'light'},'#templateTopic':{value:'education'},'#templateResultCount':{},'.premium-template-empty':{classList:{toggle(){}}}};
 const item={hidden:false};const card={dataset:{templateId:'a',templateSearch:'Giáo dục Đẹp',templateTone:'light',templateTopic:'education'},classList:{toggle(){}},closest:()=>item};
 const section={querySelector:s=>nodes[s],querySelectorAll:s=>s==='.premium-template'?[card]:[]};
 const snippet=source.slice(source.indexOf('  const applyTemplateFilter='),source.indexOf("  section.querySelector('#templateSearch')?.addEventListener"));
 const ctx=vm.createContext({section,templates:[{}],activeFilter:'all',sortCards(){},favorites:new Set(),recents:[],recommendedIds:new Set()});
 vm.runInContext(norm+snippet+';this.filter=applyTemplateFilter;',ctx);ctx.filter();assert.equal(item.hidden,false);
 nodes['#templateTopic'].value='news';ctx.filter();assert.equal(item.hidden,true);assert.equal(nodes['#templateResultCount'].textContent,'0 / 1 mẫu');
 nodes['#templateTopic'].value='all';nodes['#templateSearch'].value='dep';ctx.filter();assert.equal(item.hidden,false);
});
test('preview does not apply candidate, reference preview cannot be used',()=>{
 const nodes={};const section={querySelector:s=>nodes[s]||(nodes[s]={})};let plays=0,opened=0;
 const snippet=source.slice(source.indexOf('  let previewTemplate='),source.indexOf("  section.querySelectorAll('[data-template-preview]')"));
 const ctx=vm.createContext({section,selectedTemplate:{id:'old'},purposeLabel:()=>'',previewVideo:{play:()=>{plays++;return Promise.resolve()}},previewDialog:{open:false,showModal(){opened++}}});
 vm.runInContext(snippet+';this.preview=openPreview;',ctx);
 ctx.preview({id:'ref',name:'Reference',renderable:false});assert.equal(nodes['#templatePreviewUse'].disabled,true);assert.equal(ctx.selectedTemplate.id,'old');
 ctx.preview({id:'new',name:'New',renderable:true});assert.equal(nodes['#templatePreviewUse'].disabled,false);assert.equal(plays,2);assert.equal(opened,2);
});
test('applying Studio keeps inputs and preset name without deferred repaint',()=>{
 const src=read('public/js/qtb-creator-complete.js');const a=src.indexOf('  function applyTemplateStudio('),b=src.indexOf('  async function saveTemplatePreset',a);
 const c={state:{templateContract:{id:'a'},templateData:{headline:'old'}},renderTemplateContract(){},updateTemplatePreview(){}};let saved,commits=0;
 const ctx=vm.createContext({core:()=>c,document:{querySelectorAll:()=>[{dataset:{v400TemplateField:'headline'},value:'new'}]},persistTemplateData:(id,data)=>saved=data,unified:()=>({commit(){commits++}}),flash(){},setTimeout(){throw Error('must not repaint form')}});
 vm.runInContext(src.slice(a,b)+';applyTemplateStudio(true);',ctx);assert.equal(c.state.templateData.headline,'new');assert.equal(saved.headline,'new');assert.equal(commits,1);
});
test('late template-contract response cannot overwrite the latest selection',async()=>{
 const html=read('public/creator-legacy.html');const a=html.indexOf('  let templateContractRequest'),b=html.indexOf("  window.addEventListener('qtb:template-selected'",a);
 const pending={};let events=0;const ctx=vm.createContext({state:{},fetch:url=>new Promise(resolve=>pending[url.split('=').pop()]=resolve),renderTemplateContract(){},clearPlan(){},templateStorageKey:x=>x,localStorage:{getItem:()=>null},window:{dispatchEvent(){events++}},CustomEvent:class{}});
 vm.runInContext(html.slice(a,b)+';this.load=loadTemplateContract;',ctx);
 const first=ctx.load({id:'first'}),second=ctx.load({id:'second'});
 pending.second({ok:true,json:async()=>({success:true,contract:{id:'second'}})});await second;
 pending.first({ok:true,json:async()=>({success:true,contract:{id:'first'}})});await first;
 assert.equal(ctx.state.templateContract.id,'second');assert.equal(events,1);
});
