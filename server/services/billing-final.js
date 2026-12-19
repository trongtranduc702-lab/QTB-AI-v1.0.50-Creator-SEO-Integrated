'use strict';
const ledger=require('./coin-ledger');
const pricing=require('./service-pricing');
function estimate(feature,input={}){
 const f=String(feature||'').toLowerCase();
 if(f==='vietsub'){const q=pricing.vietsubQuote(input.durationSeconds);return{feature:f,estimatedCoins:q.coins,formula:`${q.baseCoins} Coin cơ bản + ${q.variableCoins} Coin cho ${q.minutes} phút`}}
 if(f==='download'){const q=input.coinCost!=null?{coins:Math.max(1,Number(input.coinCost)||1)}:pricing.downloadQuote(input);return{feature:f,estimatedCoins:q.coins,formula:'Giá tải/xử lý lấy từ bảng giá server'}};
 if(f==='tts'){const q=pricing.openAiTtsQuote(input.chars);return{feature:f,estimatedCoins:q.coins,formula:`${q.coins} Coin cho ${q.billingUnits.toLocaleString('vi-VN')} × 1.000 ký tự`}};
 return{feature:f||'job',estimatedCoins:Math.max(0,Number(input.coinCost||input.estimatedCoins||0)||0),formula:'Server xác nhận giá cuối trước khi charge'};
}
function audit(db){
 const issues=[];const seen=new Map();for(const r of db.coinLedger||[]){if(!r||!r.userId)continue;const k=[r.userId,r.feature||'system',r.type||'',r.sourceId||''].join('|');if(r.sourceId){const prev=seen.get(k);if(prev&&Number(prev.delta)!==Number(r.delta))issues.push({code:'IDEMPOTENCY_CONFLICT',key:k});else if(prev)issues.push({code:'DUPLICATE_LEDGER_KEY',key:k});seen.set(k,r)}}
 for(const [id,u] of Object.entries(db.users||{}))if(id!=='guest'&&Number(u.balance||0)<0)issues.push({code:'NEGATIVE_BALANCE',userId:id});
 return{ok:issues.length===0,issues};
}
module.exports={estimate,audit,charge:ledger.chargeCoin,refund:ledger.refundCoin};
