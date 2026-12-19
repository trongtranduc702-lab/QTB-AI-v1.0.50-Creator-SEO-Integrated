import React from 'react';
import type {ProductionAnalyticsReport} from './production-analytics';

export interface ProductionAnalyticsPanelProps {report:ProductionAnalyticsReport; onSelectScene?:(sceneIndex:number)=>void}

export const ProductionAnalyticsPanel:React.FC<ProductionAnalyticsPanelProps>=({report,onSelectScene})=> <section aria-label="Production analytics" style={{display:'grid',gap:12}}>
  <header style={{display:'flex',justifyContent:'space-between',alignItems:'end',gap:12}}>
    <div><strong>Quality score</strong><div style={{fontSize:12,opacity:.62}}>{report.readyForFinal?'Ready for final render':'Needs review before final'}</div></div>
    <div style={{fontSize:28,fontWeight:800,lineHeight:1}}>{report.score}<span style={{fontSize:12,opacity:.55}}>/100 · {report.grade}</span></div>
  </header>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:7}}>{report.metrics.map((metric)=><div key={metric.metric} style={{padding:9,border:'1px solid rgba(255,255,255,.09)',borderRadius:10}}><div style={{fontSize:11,opacity:.6}}>{metric.metric}</div><b>{metric.score}</b></div>)}</div>
  <div><b style={{fontSize:12}}>Fix first</b><div style={{display:'grid',gap:6,marginTop:6}}>{report.scenePriorities.filter((s)=>s.priority!=='healthy').slice(0,4).map((scene)=><button key={scene.sceneIndex} type="button" onClick={()=>onSelectScene?.(scene.sceneIndex)} style={{textAlign:'left',padding:8,borderRadius:9}}><b>Scene {scene.sceneIndex+1} · {scene.score}</b><div style={{fontSize:11,opacity:.65}}>{scene.suggestion??scene.topIssue}</div></button>)}</div></div>
</section>;
