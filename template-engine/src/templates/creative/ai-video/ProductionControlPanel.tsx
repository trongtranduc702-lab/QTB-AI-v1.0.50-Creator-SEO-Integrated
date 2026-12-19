import React from 'react';
import type {AiVideoProductionPlan} from './production-plan';
import {buildProductionControlModel, type CreatorPanelTab, type CreatorPreviewMode} from './production-control';

export interface ProductionControlPanelProps {
  plan: AiVideoProductionPlan;
  previewMode?: CreatorPreviewMode;
  activeTab?: CreatorPanelTab;
  selectedScene?: number;
  onSelectScene?: (sceneIndex: number) => void;
  onPreviewModeChange?: (mode: CreatorPreviewMode) => void;
  onRerenderScene?: (sceneIndex: number) => void;
}

export const ProductionControlPanel: React.FC<ProductionControlPanelProps> = ({
  plan,
  previewMode = 'balanced',
  activeTab = 'storyboard',
  selectedScene = 0,
  onSelectScene,
  onPreviewModeChange,
  onRerenderScene,
}) => {
  const model = buildProductionControlModel(plan, previewMode, activeTab);
  return <section aria-label="AI video production controls" style={{display:'grid',gap:14,fontFamily:'Inter,system-ui,sans-serif',color:'#f5f7fb'}}>
    <header style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
      <div><strong>Production</strong><div style={{fontSize:12,opacity:.68}}>QA {model.overallScore}/100 · {model.attentionCount} scene cần xem</div></div>
      <div style={{display:'flex',gap:6}}>{(['draft','balanced','final'] as CreatorPreviewMode[]).map((mode)=><button key={mode} type="button" aria-pressed={previewMode===mode} onClick={()=>onPreviewModeChange?.(mode)} style={{padding:'8px 11px',borderRadius:999,border:'1px solid rgba(255,255,255,.13)',background:previewMode===mode?'rgba(255,255,255,.14)':'transparent',color:'inherit'}}>{mode}</button>)}</div>
    </header>
    <div role="list" style={{display:'grid',gap:8,maxHeight:420,overflow:'auto'}}>{model.rows.map((row)=><article role="listitem" key={row.sceneIndex} onClick={()=>onSelectScene?.(row.sceneIndex)} style={{display:'grid',gridTemplateColumns:'44px minmax(0,1fr) auto',gap:10,alignItems:'center',padding:10,borderRadius:14,border:`1px solid ${selectedScene===row.sceneIndex?'rgba(255,255,255,.28)':'rgba(255,255,255,.09)'}`,background:selectedScene===row.sceneIndex?'rgba(255,255,255,.08)':'rgba(255,255,255,.035)',cursor:'pointer'}}>
      <div style={{width:36,height:36,borderRadius:10,display:'grid',placeItems:'center',background:'rgba(255,255,255,.08)',fontVariantNumeric:'tabular-nums'}}>{row.sceneIndex+1}</div>
      <div style={{minWidth:0}}><div style={{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{row.title}</div><div style={{fontSize:11,opacity:.6}}>{row.archetype} · {row.composition} · {row.mediaLabel}</div></div>
      <div style={{display:'grid',justifyItems:'end',gap:4}}><span style={{fontSize:12}}>{row.qaScore}</span><button type="button" onClick={(event)=>{event.stopPropagation();onRerenderScene?.(row.sceneIndex)}} style={{fontSize:11,padding:'5px 8px',borderRadius:8,border:'1px solid rgba(255,255,255,.12)',background:'transparent',color:'inherit'}}>Render lại</button></div>
    </article>)}</div>
  </section>;
};
