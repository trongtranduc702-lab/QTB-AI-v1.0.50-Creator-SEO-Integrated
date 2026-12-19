'use strict';
const express=require('express'),fs=require('fs'),path=require('path');
const {providerFor}=require('../services/creator-storyboard-ai');
const characterAnimation=require('../services/creator-character-animation');
const router=express.Router(),file=path.join(__dirname,'../config/external-video-templates.json');
function listExternal(){const data=JSON.parse(fs.readFileSync(file,'utf8'));if(!Array.isArray(data.templates))throw Error('Danh sách template không hợp lệ.');return data.templates.filter(t=>t&&t.enabled===true&&/^[a-z0-9-]{1,80}$/.test(String(t.id))).map(t=>({id:t.id,name:String(t.name||t.id).slice(0,120),orientation:t.orientation||null,max_seconds:t.max_seconds||null,price_coin:Number.isFinite(t.price_coin)&&t.price_coin>=0?t.price_coin:null,preview:typeof t.preview==='string'&&(/^\/(?!\/)/.test(t.preview)||/^https:\/\//.test(t.preview))?t.preview:null}));}
function listTramai(){const catalog=JSON.parse(fs.readFileSync(path.join(__dirname,'../../public/videos/tramai-templates/catalog.json'),'utf8'));const {getTemplateContract}=require('../services/template-contracts');if(!Array.isArray(catalog))throw Error('Danh sách TraMai không hợp lệ.');return catalog.filter(t=>t&&/^(creative|news)\/[a-z0-9-]+$/.test(String(t.id||''))&&getTemplateContract(t.id)).map(t=>({id:t.id,name:String(t.name||t.id).slice(0,120),category:t.category,kind:'tramai',orientation:'9:16',price_coin:null,preview:typeof t.file==='string'&&t.file.startsWith('/videos/tramai-templates/')?t.file:null,poster:typeof t.poster==='string'&&t.poster.startsWith('/images/template-thumbs/')?t.poster:null,available_preview:true}));}
const paperCut={
  id:require('../services/creator-paper-export').TEMPLATE,name:'Giấy cắt · Stop-motion',
  category:'creative',kind:'paper-cut',orientation:null,max_seconds:180,price_coin:null,
  preview:'/images/template-thumbs/creator-paper-cut.jpg',
};
function list(){return [characterAnimation.template,paperCut,...listTramai(),...require('../services/creator-skill-templates').list(),...listExternal().map(t=>({...t,kind:'external'}))].map(template=>({...template,aiProvider:providerFor(template.id)}));}
router.get('/',(_req,res)=>{try{res.setHeader('Cache-Control','no-store');res.json({success:true,templates:list()})}catch(_){res.status(503).json({success:false,error:'Không đọc được danh sách template.'})}});
// A template is not executable until a tested adapter and real coin settlement exist.
router.post('/render',(_req,res)=>res.status(503).json({success:false,error:'Template chưa được cài và kiểm thử bộ dựng. Chưa tạo job và không trừ Coin.'}));
module.exports={router,list};
