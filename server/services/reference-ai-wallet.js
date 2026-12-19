'use strict';
const crypto=require('crypto');
const {readDB,writeDB,getUser}=require('../data/db');
const ledger=require('./coin-ledger');
function record(owner,id){return {userId:String(owner),feature:'reference-ai',sourceId:String(id)}}
const key=(owner,id)=>crypto.createHash('sha256').update(String(owner)+'\0'+String(id)).digest('hex');
function journal(db){if(!db.referenceAiPayments||typeof db.referenceAiPayments!=='object'||Array.isArray(db.referenceAiPayments))db.referenceAiPayments={};return db.referenceAiPayments}
module.exports={
 charge(owner,id,coins){
  const db=readDB(),entries=journal(db),previous=entries[key(owner,id)];getUser(db,String(owner));
  if(previous){if(previous.coins!==coins||previous.refunded)return {ok:false,error:'Lượt thanh toán này đã thay đổi hoặc đã hoàn Coin. Lấy báo giá mới.'};return {ok:true,applied:false,duplicate:true,newBalance:db.users[String(owner)].balance}}
  const result=ledger.chargeCoin(db,{...record(owner,id),amount:coins,title:'AI phân tích mẫu và tạo storyboard'});
  if(result.ok){entries[key(owner,id)]={coins,charged:true,refunded:false,createdAt:Date.now()};writeDB(db)}return result;
 },
 refund(owner,id,coins,wasCharged=false){
  const db=readDB(),entries=journal(db),paymentKey=key(owner,id),previous=entries[paymentKey],rec=record(owner,id);
  if(previous?.refunded)return previous.coins===coins?{ok:true,applied:false,duplicate:true}:{ok:false};
  const charge=ledger.findTransaction(db,{...rec,type:'charge'});
  if(!previous&&!charge)return wasCharged?{ok:false,error:'Cần đối soát giao dịch trước khi hoàn Coin.'}:{ok:true,applied:false};
  if((previous&&previous.coins!==coins)||(charge&&Number(charge.delta)!==-coins))return {ok:false,error:'Giao dịch cần đối soát.'};
  const result=ledger.refundCoin(db,{...rec,amount:coins,title:'Hoàn Coin AI video mẫu lỗi/hủy'});
  if(result.ok){entries[paymentKey]={...(previous||{coins,charged:true,createdAt:Date.now()}),refunded:true,refundedAt:Date.now()};writeDB(db)}return result;
 }
};
