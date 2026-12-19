'use strict';
const express=require('express'),fs=require('fs'),path=require('path'),crypto=require('crypto'),{spawn}=require('child_process');
const {OUTPUTS_DIR,DATA_ROOT}=require('../storage');
const core=require('../../public/js/qtb-html-studio-core');
const narration=require('../services/video-eleven-narration');
const requestBilling=require('../services/request-billing');
const pricing=require('../services/service-pricing');
const router=express.Router(),jobs=new Map();let busy=false;
router.post('/html-render',(req,res)=>{
 let dir,input,billing=null;
 try{
  const project=core.validate(req.body);if(busy)return res.status(429).json({success:false,error:'Máy chủ đang xuất một video. Hãy thử lại sau.'});
  for(const [id,j]of jobs)if(Date.now()-j.created>3600000)jobs.delete(id);
  if(jobs.size>=100)return res.status(429).json({success:false,error:'Máy chủ đã nhận nhiều video. Hãy thử lại sau.'});
  narration.check(project.scenes);
  const id=crypto.randomBytes(18).toString('hex');dir=path.join(OUTPUTS_DIR,'html_studio_'+id);fs.mkdirSync(dir,{recursive:true});
  const renderQuote=pricing.localRenderQuote(Math.max(1,project.scenes.length)*6);billing=requestBilling.reserve(req,{amount:renderQuote.coins,feature:'html_render',title:'HTML → MP4 · Xuất video',note:`${project.scenes.length} cảnh · render máy chủ`});if(!billing.ok)throw Object.assign(Error(billing.error),{status:billing.status});
  const temp=path.join(DATA_ROOT,'html-studio');fs.mkdirSync(temp,{recursive:true});input=path.join(temp,id+'.json');fs.writeFileSync(input,JSON.stringify(project),{mode:0o600});
  const job={created:Date.now(),status:'rendering',progress:0,owner:String(req.user?.userId||''),url:'/outputs/html_studio_'+id+'/video.mp4',coinCost:billing.coins,newBalance:billing.newBalance,billing};jobs.set(id,job);busy=true;
  const child=spawn(process.execPath,[path.resolve(__dirname,'../../template-engine/scripts/render-html-studio.mjs'),input,path.join(dir,'video.mp4')],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  let log='',pending='',settled=false,timedOut=false;
  const timer=setTimeout(()=>{timedOut=true;child.kill('SIGTERM');setTimeout(()=>{if(!settled)child.kill('SIGKILL')},5000).unref()},1800000);timer.unref();
  function finish(error){if(settled)return;settled=true;clearTimeout(timer);busy=false;try{fs.unlinkSync(input)}catch{}if(error){job.status='error';job.error=error;if(job.billing)requestBilling.refund(job.billing,error);fs.rmSync(dir,{recursive:true,force:true})}else{job.status='done';job.progress=100}}
  child.stdout.on('data',b=>{pending+=b;const lines=pending.split('\n');pending=lines.pop().slice(-2000);for(const line of lines)try{job.progress=Math.min(99,Math.max(0,Number(JSON.parse(line).progress)||0))}catch{}});
  child.stderr.on('data',b=>{log=(log+b).slice(-2500)});
  child.once('error',()=>finish('Không khởi động được bộ dựng video.'));
  child.once('close',code=>finish(code===0&&fs.existsSync(path.join(dir,'video.mp4'))?null:timedOut?'Xuất quá lâu. Hãy giảm thời lượng.':'Không xuất được MP4. Kiểm tra Chromium, FFmpeg và phần cài đặt template-engine. '+log.split('\n').filter(Boolean).slice(-1).join('').slice(0,220)));
  res.status(202).json({success:true,job:id,coinCost:billing.coins,newBalance:billing.newBalance});
 }catch(e){if(billing)requestBilling.refund(billing,e.message);if(input)try{fs.unlinkSync(input)}catch{}if(dir)fs.rmSync(dir,{recursive:true,force:true});res.status(e.status||400).json({success:false,error:e.message})}
});
router.get('/html-jobs/:id',(req,res)=>{res.setHeader('Cache-Control','no-store');const j=jobs.get(req.params.id);if(!j||Date.now()-j.created>3600000||(j.owner&&j.owner!==String(req.user?.userId||'')))return res.status(404).json({success:false,error:'Không tìm thấy lượt xuất video.'});res.json({success:true,status:j.status,progress:j.progress,...(j.status==='done'?{url:j.url}:{}),...(j.error?{error:j.error}:{})})});
module.exports=router;
