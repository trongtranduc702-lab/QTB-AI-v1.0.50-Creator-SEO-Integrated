'use strict';
const {readDB,writeDB}=require('../data/db');
const ledger=require('./coin-ledger');
const spending=require('./coin-spend-control');

function userIdFor(req){return String(req?.user?.userId||req?.userId||'').trim()||(process.env.NODE_ENV==='production'?'':'demo_user')}
function reserve(req,{amount,feature,title,note='',sourceId}){
  const uid=userIdFor(req),coins=Math.max(0,Math.ceil(Number(amount)||0));
  if(!uid)return process.env.NODE_ENV==='production'?{ok:false,status:401,error:'Đăng nhập để sử dụng dịch vụ tính Coin.'}:{ok:true,coins:0,sourceId:null};
  if(!coins)return {ok:true,coins:0,sourceId:null};
  const db=readDB(),user=db.users?.[uid];
  if(!user&&process.env.NODE_ENV!=='production')return {ok:true,uid:null,coins:0,sourceId:null};
  if(!user)return {ok:false,status:401,error:'Tài khoản Coin không hợp lệ.'};
  if(Number(user.balance||0)<coins)return {ok:false,status:402,error:`Không đủ Coin (cần ${coins}, hiện có ${Number(user.balance)||0}).`};
  const budget=spending.canCharge(db,uid,coins);if(!budget.ok)return {ok:false,status:429,error:budget.error,code:budget.code};
  const id=String(sourceId||`svc_${require('crypto').randomBytes(12).toString('hex')}`);
  const charged=ledger.chargeCoin(db,{userId:uid,amount:coins,feature,type:'charge',sourceId:id,title,note});
  if(!charged.ok)return {ok:false,status:charged.error==='Không đủ Coin.'?402:429,error:charged.error};
  writeDB(db);return {ok:true,uid,coins,sourceId:id,newBalance:charged.newBalance,feature,title,note};
}
function refund(reservation,reason='Tác vụ không hoàn tất'){
  if(!reservation?.uid||!reservation?.coins||!reservation?.sourceId)return {ok:true,coins:0};
  const db=readDB();const result=ledger.refundCoin(db,{userId:reservation.uid,amount:reservation.coins,feature:reservation.feature,type:'refund',sourceId:`${reservation.sourceId}:refund`,title:`Hoàn Coin · ${reservation.title}`,note:String(reason).slice(0,220)});
  if(result.ok)writeDB(db);return result;
}
function settle(reservation,actualCoins){
  if(!reservation?.uid)return {ok:true,coins:0};
  const actual=Math.max(0,Math.ceil(Number(actualCoins)||0));
  if(actual===reservation.coins)return {ok:true,coins:actual,newBalance:reservation.newBalance};
  if(actual<reservation.coins){const db=readDB(),result=ledger.refundCoin(db,{userId:reservation.uid,amount:reservation.coins-actual,feature:reservation.feature,type:'refund',sourceId:`${reservation.sourceId}:adjust`,title:`Điều chỉnh Coin · ${reservation.title}`,note:'Hoàn phần chênh lệch theo mức dùng thực tế.'});if(result.ok)writeDB(db);return {...result,coins:actual}}
  const db=readDB(),user=db.users?.[reservation.uid];
  if(!user||Number(user.balance||0)<actual-reservation.coins)return {ok:false,status:402,error:'Chi phí thực tế cao hơn báo giá và số dư Coin còn thiếu.'};
  const budget=spending.canCharge(db,reservation.uid,actual-reservation.coins);if(!budget.ok)return {ok:false,status:429,error:budget.error,code:budget.code};
  const result=ledger.chargeCoin(db,{userId:reservation.uid,amount:actual-reservation.coins,feature:reservation.feature,type:'charge',sourceId:`${reservation.sourceId}:adjust`,title:reservation.title,note:'Điều chỉnh theo mức dùng thực tế.'});if(result.ok)writeDB(db);return {...result,coins:actual};
}
module.exports={reserve,refund,settle,userIdFor};
