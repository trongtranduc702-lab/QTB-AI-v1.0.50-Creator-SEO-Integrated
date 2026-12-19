import React from 'react';
import type {ProductionInfrastructureReport} from './production-infrastructure';

export function InfrastructureHealthPanel({report}:{report:ProductionInfrastructureReport}){
  return <div style={{display:'grid',gap:10}}>
    <div style={{display:'flex',justifyContent:'space-between',gap:10,alignItems:'center'}}><b>Infrastructure</b><span>{report.score}/100 · {report.ready?'Ready':'Setup needed'}</span></div>
    {report.checks.map(c=><div key={c.id} style={{padding:'9px 10px',border:'1px solid rgba(255,255,255,.09)',borderRadius:12,opacity:c.ok?1:.72}}><b>{c.ok?'✓':c.blocking?'!':'•'} {c.id}</b><div style={{fontSize:12,opacity:.72,marginTop:3}}>{c.detail}</div></div>)}
  </div>;
}
