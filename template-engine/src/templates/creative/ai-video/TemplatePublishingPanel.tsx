import React from 'react';
import type {CreatorTemplateRelease,TemplatePublishStatus} from './template-publishing';

export const TemplatePublishingPanel: React.FC<{release:CreatorTemplateRelease;onStatusChange?:(status:TemplatePublishStatus)=>void;onDuplicate?:()=>void;onExport?:()=>void}> = ({release,onStatusChange,onDuplicate,onExport}) => <section aria-label="Template publishing" style={{display:'grid',gap:12,padding:14,borderRadius:16,background:'rgba(255,255,255,.045)',color:'#f5f7fb'}}>
  <header><strong>{release.name}</strong><div style={{fontSize:12,opacity:.62}}>v{release.version} · {release.status} · {release.checksum}</div></header>
  {(release.thumbnail||release.demoVideo)&&<div style={{fontSize:12,opacity:.7}}>Preview assets: {release.thumbnail?'thumbnail ':''}{release.demoVideo?'demo-video':''}</div>}
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{(['draft','published','archived'] as TemplatePublishStatus[]).map(status=><button type="button" key={status} aria-pressed={release.status===status} onClick={()=>onStatusChange?.(status)} style={{padding:'8px 10px',borderRadius:10,border:'1px solid rgba(255,255,255,.12)',background:release.status===status?'rgba(255,255,255,.13)':'transparent',color:'inherit'}}>{status}</button>)}</div>
  <div style={{display:'flex',gap:8}}><button type="button" onClick={onDuplicate}>Duplicate</button><button type="button" onClick={onExport}>Export JSON</button></div>
</section>;
