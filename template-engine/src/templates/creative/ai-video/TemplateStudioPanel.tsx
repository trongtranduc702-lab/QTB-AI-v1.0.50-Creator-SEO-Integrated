import React from 'react';
import type {AiVideoStylePreset} from './types';
import type {AiVideoTemplateStudioConfig} from './studio';

export interface TemplateStudioPanelProps {
  value: AiVideoTemplateStudioConfig;
  onChange: (next: AiVideoTemplateStudioConfig) => void;
  compact?: boolean;
}

const field: React.CSSProperties = {display: 'grid', gap: 6};
const input: React.CSSProperties = {width: '100%', minHeight: 40, borderRadius: 12, border: '1px solid rgba(148,163,184,.22)', background: 'rgba(15,23,42,.72)', color: '#fff', padding: '8px 10px'};

export const TemplateStudioPanel: React.FC<TemplateStudioPanelProps> = ({value, onChange, compact = false}) => {
  const patch = (next: Partial<AiVideoTemplateStudioConfig>) => onChange({...value, ...next});
  const patchMotion = (next: Partial<AiVideoTemplateStudioConfig['motion']>) => patch({motion: {...value.motion, ...next}});
  const patchType = (next: Partial<AiVideoTemplateStudioConfig['typography']>) => patch({typography: {...value.typography, ...next}});
  const patchPalette = (next: Partial<AiVideoTemplateStudioConfig['palette']>) => patch({palette: {...value.palette, ...next}});
  return (
    <section style={{display: 'grid', gap: 14, padding: compact ? 14 : 18, borderRadius: 20, background: 'rgba(2,6,23,.9)', color: '#fff'}}>
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12}}>
        <div><div style={{fontSize: 13, opacity: .68}}>Creator AI Video</div><strong style={{fontSize: 18}}>Template Studio</strong></div>
        <span style={{fontSize: 12, opacity: .72}}>v2.49</span>
      </div>
      <label style={field}>Tên template<input style={input} value={value.name} onChange={(e) => patch({name: e.target.value})}/></label>
      <label style={field}>Base preset<select style={input} value={value.basePreset} onChange={(e) => patch({basePreset: e.target.value as AiVideoStylePreset})}><option value="cinematic">Cinematic</option><option value="viral">Viral</option><option value="tech">Tech</option><option value="editorial">Editorial</option><option value="minimal">Minimal</option><option value="pixel">Pixel</option></select></label>
      <div style={{display: 'grid', gridTemplateColumns: compact ? '1fr 1fr' : 'repeat(3,minmax(0,1fr))', gap: 10}}>
        {(['background','accent','accent2'] as const).map((key) => <label key={key} style={field}><span style={{fontSize: 12, opacity: .72}}>{key}</span><input type="color" style={{...input, padding: 4}} value={value.palette[key]} onChange={(e) => patchPalette({[key]: e.target.value})}/></label>)}
      </div>
      <label style={field}>Headline scale <strong>{value.typography.headlineScale.toFixed(2)}×</strong><input type="range" min="0.72" max="1.5" step="0.01" value={value.typography.headlineScale} onChange={(e) => patchType({headlineScale: Number(e.target.value)})}/></label>
      <label style={field}>Motion scale <strong>{value.motion.motionScale.toFixed(2)}×</strong><input type="range" min="0" max="1.75" step="0.05" value={value.motion.motionScale} onChange={(e) => patchMotion({motionScale: Number(e.target.value)})}/></label>
      <label style={field}>Caption<select style={input} value={value.typography.captionVariant} onChange={(e) => patchType({captionVariant: e.target.value as AiVideoTemplateStudioConfig['typography']['captionVariant']})}><option value="minimal">Minimal</option><option value="classic">Classic</option><option value="viral">Viral</option></select></label>
    </section>
  );
};
