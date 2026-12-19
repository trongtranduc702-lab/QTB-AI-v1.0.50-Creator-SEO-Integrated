'use strict';

const {createRateLimiter}=require('./security');

const mediaNamespaces=new Set([
  'ai','background','creator','download','enhance','motion','music','preview',
  'storage-transfer','tts','v860','video60','vietsub','studio-hub','publish',
]);
const expensiveReads=new Set(['download/diagnostics','motion/status']);
const safeMethods=new Set(['GET','HEAD','OPTIONS']);
const lightWrites=[
  /^creator\/(?:storyboard|projects|jobs\/quote|jobs\/[^/]+\/cancel)$/,
  /^storage-transfer\/(?:sessions(?:\/|$)|download-link$)/,
  /\/(?:cancel|estimate|quote)$/,
];

function needsAccount(method, relativePath) {
  if(method==='OPTIONS')return false;
  const normalized=relativePath.toLowerCase().replace(/^\/+|\/+$/g,'');
  if(safeMethods.has(method))return expensiveReads.has(normalized);
  return mediaNamespaces.has(normalized.split('/')[0]);
}

function accountLimiter({production,maxEntries,accountPerMinute=180,heavyPerMinute=6,heavyPerDay=60}){
  const common={maxEntries,key:req=>req.user.userId};
  const account=createRateLimiter({...common,max:accountPerMinute});
  const heavy=createRateLimiter({...common,max:heavyPerMinute,message:'Tài khoản đã gửi nhiều tác vụ. Vui lòng thử lại sau.'});
  const daily=createRateLimiter({...common,max:heavyPerDay,windowMs:86400000,message:'Tài khoản đã đạt giới hạn tác vụ hôm nay.'});
  return (req,res,next)=>{
    const required=needsAccount(req.method,req.path);
    if(!req.user?.userId){
      if(production&&required)return res.status(401).json({success:false,code:'LOGIN_REQUIRED',error:'Đăng nhập Google để sử dụng công cụ này.'});
      return next();
    }
    const relative=req.path.toLowerCase().replace(/^\/+|\/+$/g,'');
    const metered=required&&!lightWrites.some(rule=>rule.test(relative));
    return account(req,res,()=>metered?heavy(req,res,()=>daily(req,res,next)):next());
  };
}

module.exports={accountLimiter,needsAccount};
