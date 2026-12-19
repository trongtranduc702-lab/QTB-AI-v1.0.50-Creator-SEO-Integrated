import React from 'react';
import type {ProductionReadinessReport} from './production-readiness';

export function ProductionReadinessPanel({report}:{report:ProductionReadinessReport}) {
  return <section style={{display:'grid',gap:12}} aria-label="Production readiness">
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline',gap:12}}><div><b>Production readiness</b><div style={{fontSize:12,opacity:.62}}>Autosave · media fallback · render queue · final gate</div></div><strong>{report.score}/100</strong></div>
    <div style={{display:'grid',gap:7}}>{report.checks.map((check)=><div key={check.id} style={{display:'flex',justifyContent:'space-between',gap:12,padding:'9px 10px',border:'1px solid rgba(255,255,255,.08)',borderRadius:12}}><span>{check.ok?'✓':'!'} {check.label}</span><span style={{fontSize:12,opacity:.62,textAlign:'right'}}>{check.detail}</span></div>)}</div>
    {report.blockers.length>0&&<div style={{padding:10,borderRadius:12,background:'rgba(255,90,90,.08)',fontSize:12,display:'grid',gap:4}}><b>Phải sửa trước Final</b>{report.blockers.map((item)=><div key={item}>• {item}</div>)}</div>}
    {report.warnings.length>0&&<div style={{padding:10,borderRadius:12,background:'rgba(255,190,90,.06)',fontSize:12,display:'grid',gap:4}}><b>Nên kiểm tra</b>{report.warnings.map((item)=><div key={item}>• {item}</div>)}</div>}
    {report.ready&&<div style={{padding:10,borderRadius:12,background:'rgba(90,255,160,.07)',fontSize:12}}>✓ Project sẵn sàng cho Final Render.</div>}
  </section>;
}
