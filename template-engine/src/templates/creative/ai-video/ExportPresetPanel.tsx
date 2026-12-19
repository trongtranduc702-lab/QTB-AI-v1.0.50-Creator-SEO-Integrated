import React from 'react';
import {CREATOR_EXPORT_PRESETS,type ExportPresetId} from './export-presets';

export interface ExportPresetPanelProps {value:ExportPresetId; durationSec:number; onChange?:(id:ExportPresetId)=>void}
export const ExportPresetPanel:React.FC<ExportPresetPanelProps>=({value,durationSec,onChange})=> <section aria-label="Export presets" style={{display:'grid',gap:10}}>
  <header><strong>Export</strong><div style={{fontSize:12,opacity:.6}}>Chọn đầu ra, safe zone và chất lượng.</div></header>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:8}}>
    {Object.values(CREATOR_EXPORT_PRESETS).map((preset)=>{
      const selected=preset.id===value; const over=Boolean(preset.maxDurationSec&&durationSec>preset.maxDurationSec);
      return <button key={preset.id} type="button" onClick={()=>onChange?.(preset.id)} style={{textAlign:'left',padding:10,borderRadius:12,border:selected?'1px solid currentColor':'1px solid rgba(255,255,255,.1)',background:selected?'rgba(255,255,255,.08)':'transparent'}}>
        <b>{preset.label}</b><div style={{fontSize:11,opacity:.65}}>{preset.width}×{preset.height} · {preset.fps}fps · {preset.codec}</div>{over&&<div style={{fontSize:11,marginTop:4}}>⚠ Duration</div>}
      </button>;
    })}
  </div>
</section>;
