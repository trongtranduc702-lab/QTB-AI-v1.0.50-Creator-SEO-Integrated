import fs from 'node:fs/promises';
import path from 'node:path';

const root=path.resolve(process.env.QTB_PROJECT_STORE_DIR ?? 'videos/.projects');
const idPattern=/^[A-Za-z0-9_.-]{1,100}$/;
const fileFor=id=>{if(!idPattern.test(id))throw new Error('Invalid project id');return path.join(root,`${id}.json`)};
const clone=value=>JSON.parse(JSON.stringify(value));

export async function loadProject(projectId){try{return JSON.parse(await fs.readFile(fileFor(projectId),'utf8'))}catch(err){if(err?.code==='ENOENT')return null;throw err}}
export async function saveProject({projectId,payload,expectedRevision}){
  await fs.mkdir(root,{recursive:true});
  const current=await loadProject(projectId);
  const currentRevision=current?.revision ?? 0;
  if(typeof expectedRevision==='number' && currentRevision!==expectedRevision) throw new Error(`Revision conflict: expected ${expectedRevision}, got ${currentRevision}`);
  const record={projectId,revision:currentRevision+1,updatedAt:Date.now(),payload:clone(payload)};
  const target=fileFor(projectId),tmp=`${target}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp,JSON.stringify(record,null,2));await fs.rename(tmp,target);return record;
}
export async function removeProject(projectId){await fs.rm(fileFor(projectId),{force:true})}
