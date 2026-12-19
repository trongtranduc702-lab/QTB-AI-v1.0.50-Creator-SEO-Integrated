import {openRenderDb} from './render-db.mjs';
const mode=process.argv[2]??'api';
if(mode==='api'){
  const port=Number(process.env.PORT??3000);const c=new AbortController();const timer=setTimeout(()=>c.abort(),2500);
  try{const res=await fetch(`http://127.0.0.1:${port}/health`,{signal:c.signal});if(!res.ok)process.exit(1);const body=await res.json();if(!body?.ok)process.exit(1);}catch{process.exit(1)}finally{clearTimeout(timer)}
  process.exit(0);
}
if(mode==='worker'){
  const workerId=process.env.QTB_WORKER_ID; if(!workerId)process.exit(1);const staleMs=Math.max(15000,Number(process.env.QTB_RENDER_STALE_MS??120000));
  try{const {db}=openRenderDb();const row=db.prepare('SELECT updated_at FROM worker_heartbeats WHERE worker_id=?').get(workerId);db.close();if(!row||Date.now()-Number(row.updated_at)>staleMs)process.exit(1);process.exit(0);}catch{process.exit(1)}
}
process.exit(2);
