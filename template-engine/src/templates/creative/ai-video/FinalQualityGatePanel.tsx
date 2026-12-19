import React from 'react';
import type {FinalQualityGateReport} from './final-quality-gate';

export const FinalQualityGatePanel=({report}:{report:FinalQualityGateReport})=><section style={{display:'grid',gap:10}}>
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline'}}><b>Final Quality Gate</b><strong>{report.score}/100</strong></div>
  <div style={{fontSize:12,opacity:.76}}>{report.ready?'Ready for Final export':'Còn điểm cần sửa trước Final export'} · Render {report.renderScore}/100 · Media variety {report.mediaDiversityScore}/100</div>
  {report.actions.length>0&&<div style={{display:'grid',gap:6,fontSize:12}}>{report.actions.slice(0,6).map((action)=><div key={action}>• {action}</div>)}</div>}
</section>;
