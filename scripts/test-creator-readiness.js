'use strict';

const assert=require('node:assert/strict');
const {once}=require('node:events');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {test}=require('node:test');
const express=require('express');

process.env.NODE_ENV='production';
const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-creator-readiness-'));
process.env.DATA_DIR=dataDir;
const {accountLimiter}=require('../server/services/browser-api-access');
const workspace=require('../server/routes/creator-workspace');
const templates=require('../server/routes/templates');
const paper=require('../server/services/creator-paper-export');
const {chromium}=require('../template-engine/node_modules/playwright');

const publicDir=path.join(__dirname,'../public');
const kim=path.join(publicDir,'images/creator-25d/kim.png');
const templateId='creator/character-25d';

test('account limits follow the authenticated account and block guest provider requests',()=>{
  const limiter=accountLimiter({production:true,heavyPerMinute:2,heavyPerDay:3});
  const call=(user,route,ip,method='POST')=>{
    const result={status:200,headers:{}};
    const res={status(code){result.status=code;return this;},
      json(body){result.body=body;},setHeader(key,value){result.headers[key]=value;}};
    limiter({method,path:route,ip,user:user?{userId:user}:null},res,()=>{});
    return result;
  };
  for(const route of ['/creator/jobs','/creator/storyboard-ai','/tts/preview','/tts/generate','/motion/prompt-render',
    '/ai','/video60/render','/music','/storage-transfer/proxy','/download','/vietsub','/preview']){
    assert.equal(call(null,route,'127.0.0.1').body.code,'LOGIN_REQUIRED',route);
  }
  assert.equal(call(null,'/templates','127.0.0.1','GET').status,200);
  assert.equal(call(null,'/sepay/webhook','127.0.0.1').status,200);
  assert.equal(call('alice','/creator/storyboard-ai','10.0.0.1').status,200);
  assert.equal(call('alice','/tts/preview','10.0.0.2').status,200);
  const limited=call('alice','/creator/jobs','10.0.0.3');
  assert.equal(limited.status,429);
  assert(Number(limited.headers['Retry-After'])>0);
  assert.equal(call('alice','/creator/jobs/quote','10.0.0.3').status,200);
  assert.equal(call('bob','/creator/jobs','10.0.0.3').status,200);

  const daily=accountLimiter({production:true,heavyPerDay:1});
  let code=200;
  const req={method:'POST',path:'/tts/generate',user:{userId:'alice'}};
  const res={setHeader(){},status(value){code=value;return this;},json(){}};
  daily(req,res,()=>{});
  daily(req,res,()=>assert.fail('daily cap should block'));
  assert.equal(code,429);
});

test('Kim defaults safely and project validation keeps only supported character settings',()=>{
  const board={template_id:templateId,duration:15,voice:'',scenes:[{id:'s1',text:'Nhìn viên đá.',seconds:1}]};
  assert.equal(workspace.normalize(board).character,undefined);
  const custom=workspace.normalize({...board,character:{coat:'#D1525B'}});
  assert.deepEqual(custom.character,{coat:'#d1525b'});
  assert.deepEqual(paper.prepareStoryboard(custom,false,{}).props.character,custom.character);
  assert.throws(()=>workspace.normalize({...board,character:{coat:'red'}}),{status:400});
  assert.throws(()=>workspace.normalize({...board,character:{image:'https://example.com/image.png'}}),{status:400});
  assert.throws(()=>workspace.normalize({...board,character:{image:'data:image/png;base64,iVBORw0KGgoAAAAA'}}),{status:400});
});

test('routes Claude Creator planning and scene rewrites to their own models',async t=>{
  const env={
    ANTHROPIC_API_KEY:'mock-anthropic',
    ANTHROPIC_MODEL:'claude-sonnet-4-6',
    QTB_CREATOR_CLAUDE_PLAN_MODEL:undefined,
    QTB_CREATOR_CLAUDE_REWRITE_MODEL:undefined,
    OPENAI_API_KEY:'mock-openai',
    OPENAI_TEXT_MODEL:'gpt-6.2-sol',
  };
  const previous=Object.fromEntries(Object.keys(env).map(name=>[name,process.env[name]]));
  function applyEnv(values){
    for(const [name,value] of Object.entries(values)){
      if(value===undefined)delete process.env[name];else process.env[name]=value;
    }
  }
  applyEnv(env);
  t.after(()=>applyEnv(previous));

  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,{body})=>{
    const request=JSON.parse(body);
    const isClaude=url==='https://api.anthropic.com/v1/messages';
    assert(isClaude||url==='https://api.openai.com/v1/responses');
    calls.push(request.model);
    const prompt=isClaude?request.messages[0].content:request.input.at(-1).content[0].text;
    const plan=/Lập đúng (\d+) cảnh/u.exec(prompt);
    const output=JSON.stringify(plan
      ? {scenes:Array.from({length:Number(plan[1])},()=>({text:'Một cảnh trong kịch bản.',seconds:5}))}
      : {text:'Lời đọc đã viết lại.'});
    return Response.json(isClaude?{stop_reason:'end_turn',content:[{type:'text',text:output}]}
      : {status:'completed',output_text:output});
  });

  const storyboard=require('../server/services/creator-storyboard-ai');
  const available=templates.list();
  const skillSources=new Map(available.filter(item=>item.aiProvider==='Claude').map(item=>[item.source,item]));
  assert.equal(skillSources.size,8);
  const request=(id,action)=>storyboard.generate({
    action,template_id:id,duration:15,orientation:'9:16',language:'vi',text:'Hạt giống lớn lên.',
    model:'request-model-must-not-override-server',
  });
  for(const {id} of skillSources.values()){
    const plan=await request(id,'plan');
    assert.equal(calls.at(-1),'claude-sonnet-5-5',id);
    assert.equal(plan.provider,'Claude');
    assert.equal(plan.scenes.reduce((total,scene)=>total+scene.seconds,0),15);
    const rewrite=await request(id,'rewrite');
    assert.equal(calls.at(-1),'claude-haiku-5-5',id);
    assert.deepEqual(rewrite,{provider:'Claude',text:'Lời đọc đã viết lại.'});
  }
  for(const id of [templateId,available.find(item=>item.kind==='tramai').id]){
    for(const action of ['plan','rewrite']){
      assert.equal((await request(id,action)).provider,'OpenAI');
      assert.equal(calls.at(-1),'gpt-6.2-sol');
    }
  }
  const anySkill=skillSources.values().next().value.id;
  applyEnv({QTB_CREATOR_CLAUDE_PLAN_MODEL:' claude-sonnet-4-6 ',QTB_CREATOR_CLAUDE_REWRITE_MODEL:'claude-haiku-4-5'});
  await request(anySkill,'plan');
  assert.equal(calls.at(-1),'claude-sonnet-4-6');
  await request(anySkill,'rewrite');
  assert.equal(calls.at(-1),'claude-haiku-4-5');
  await require('../server/services/text-provider').claudeResponsesJson({prompt:'Dịch tiêu đề.'});
  assert.equal(calls.at(-1),'claude-sonnet-4-6');
});

test('Creator demo, account draft, custom PNG and playable MP4 work through browser and server',async t=>{
  const app=express();
  app.use(express.json({limit:'12mb'}));
  // The only authenticated identity in this isolated fixture is injected here.
  app.use((req,res,next)=>{
    if(req.headers['x-test-editor']==='creator-test-user')req.user={userId:'creator-test-user'};
    next();
  });
  app.get('/auth/me',(req,res)=>res.json(req.user?{loggedIn:true,user:req.user}:{loggedIn:false,previewOnly:true}));
  app.use('/api',accountLimiter({production:true,heavyPerMinute:20}));
  app.use('/api/templates',templates.router);
  app.use('/api/creator',workspace.router);
  app.use(express.static(publicDir));
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  const {resolveBrowserExecutable}=await import('../template-engine/scripts/browser-executable.mjs');
  const browser=await chromium.launch({executablePath:await resolveBrowserExecutable()});
  t.after(()=>browser.close());
  async function chooseKim(page) {
    await page.locator('#script').fill('Kim quan sát viên đá.');
    await page.locator('#toTemplates').click();
    await page.locator('#templateSource').selectOption('character-25d');
    await page.getByRole('button',{name:/Kim và viên đá bí ẩn/}).click();
    await page.locator('#toScenes').click();
    await page.locator('#creatorCharacter').waitFor();
    assert.equal(await page.locator('#creatorCharacterName').textContent(),'Kim mặc định');
  }
  const guest=await browser.newContext({viewport:{width:390,height:844}});
  const preview=await guest.newPage();
  const writes=[];
  preview.on('request',request=>{if(request.method()!=='GET'&&request.url().includes('/api/'))writes.push(request.url());});
  await preview.goto(base+'/video60.html?demo=1');
  await preview.locator('#creatorGuest').waitFor();
  await preview.locator('#creatorSamples > summary').click();
  assert(await preview.locator('[data-sample]').count()>=1);
  await chooseKim(preview);
  assert(await preview.locator('#saveCreatorProject').isDisabled());
  await preview.locator('#toExport').click();
  assert(await preview.locator('#exportButton').isDisabled());
  assert.deepEqual(writes,[]);
  assert.equal(await preview.evaluate(()=>document.documentElement.scrollWidth),390);
  await guest.close();

  const editor=await browser.newContext({extraHTTPHeaders:{'x-test-editor':'creator-test-user'}});
  const page=await editor.newPage();
  await page.goto(base+'/video60.html');
  await chooseKim(page);
  await page.locator('#creatorCharacterOptions > summary').click();
  await page.locator('#creatorCharacterCoat').evaluate(input=>{
    input.value='#d1525b';input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.match(await page.locator('#creatorCharacterName').textContent(),/tùy chỉnh/);
  await page.locator('#saveCreatorProject').click();
  await page.waitForURL(/\?project=[0-9a-f]{24}/);
  const id=new URL(page.url()).searchParams.get('project');
  await page.reload();
  await page.locator('#creatorCharacterName').filter({hasText:/tùy chỉnh/}).waitFor();
  assert.equal(await page.locator('#creatorCharacterCoat').inputValue(),'#d1525b');
  assert.equal((await fetch(base+'/api/creator/projects/'+id)).status,401);

  await page.locator('#creatorCharacterOptions > summary').click();
  await page.locator('#creatorCharacterFile').setInputFiles(kim);
  await page.locator('#creatorCharacterName').filter({hasText:'Nhân vật riêng'}).waitFor();
  await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/creator/projects')&&r.request().method()==='POST'),page.locator('#saveCreatorProject').click()]);
  const saved=await page.request.get(base+'/api/creator/projects/'+id);
  assert((await saved.json()).project.storyboard.character.image.startsWith('data:image/png;base64,'));
  await page.locator('#resetCreatorCharacter').click();
  assert.equal(await page.locator('#creatorCharacterName').textContent(),'Kim mặc định');
  await page.locator('#scene-seconds-scene-1').fill('1.2');
  await page.locator('#toExport').click();
  await page.locator('#paperVoice').uncheck();
  await page.locator('#exportButton').click();
  await page.locator('#paperDownload').waitFor({timeout:120000});
  const output=await page.request.get(new URL(await page.locator('#paperDownload').getAttribute('href'),base).href);
  assert.equal(output.status(),200);
  assert.match(output.headers()['content-type'],/video\/mp4/);
  assert.equal((await output.body()).toString('ascii',4,8),'ftyp');
  assert(fs.statSync(kim).size>100000);
});

test.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));
