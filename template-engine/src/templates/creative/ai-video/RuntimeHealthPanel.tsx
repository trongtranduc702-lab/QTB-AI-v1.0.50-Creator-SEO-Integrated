import React from 'react';
import type {CreatorRuntimeHealth} from './runtime-health';
export function RuntimeHealthPanel({health}:{health:CreatorRuntimeHealth}){
  return <div style={{display:'grid',gap:10}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><b>Runtime</b><span>{health.score}/100 · {health.ready?'Ready':'Setup needed'}</span></div>{health.checks.map(c=><div key={c.id} style={{padding:'9px 10px',border:'1px solid rgba(255,255,255,.09)',borderRadius:12,opacity:c.ok?1:.72}}><b>{c.ok?'✓':'•'} {c.id}</b><div style={{fontSize:12,opacity:.72,marginTop:3}}>{c.detail}</div></div>)}</div>;
}
