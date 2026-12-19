import React from 'react';
import type {AiComposedScene, SceneComposition} from './scene-composer';
import type {CameraMove} from './types';
import type {SceneInspectorPatch} from './scene-inspector';

const compositions: SceneComposition[] = ['hero-typography','media-fullbleed','media-split','stat-focus','chart-stage','compare-split','steps-stack','timeline-track','device-frame','node-diagram','montage-grid','quiet-focus'];
const cameras: CameraMove[] = ['none','push-in','pull-out','pan-left','pan-right','pan-up','pan-down','drift'];

export interface SceneInspectorProps { scene: AiComposedScene; onChange?: (patch: SceneInspectorPatch) => void; onRegenerateMedia?: () => void; }

export const SceneInspector: React.FC<SceneInspectorProps> = ({scene,onChange,onRegenerateMedia}) => <aside aria-label={`Scene ${scene.index+1} inspector`} style={{display:'grid',gap:14,padding:14,borderRadius:16,background:'rgba(255,255,255,.045)',color:'#f5f7fb',fontFamily:'Inter,system-ui,sans-serif'}}>
  <div><strong>Scene {scene.index+1}</strong><div style={{fontSize:12,opacity:.62}}>{scene.archetype} · {scene.dominantElement}</div></div>
  <label style={{display:'grid',gap:6,fontSize:12}}>Layout<select value={scene.composition} onChange={(e)=>onChange?.({composition:e.target.value as SceneComposition})} style={{padding:9,borderRadius:10}}>{compositions.map(v=><option key={v}>{v}</option>)}</select></label>
  <label style={{display:'grid',gap:6,fontSize:12}}>Camera<select value={scene.camera} onChange={(e)=>onChange?.({camera:e.target.value as CameraMove})} style={{padding:9,borderRadius:10}}>{cameras.map(v=><option key={v}>{v}</option>)}</select></label>
  <label style={{display:'grid',gap:6,fontSize:12}}>Camera intensity<input type="range" min="0" max="2" step="0.05" value={scene.cameraIntensity} onChange={(e)=>onChange?.({cameraIntensity:Number(e.target.value)})}/></label>
  <label style={{display:'grid',gap:6,fontSize:12}}>Headline max words<input type="number" min="3" max="16" value={scene.headlineMaxWords} onChange={(e)=>onChange?.({headlineMaxWords:Number(e.target.value)})} style={{padding:9,borderRadius:10}}/></label>
  <label style={{display:'grid',gap:6,fontSize:12}}>Visual direction<textarea value={scene.visualInstruction} onChange={(e)=>onChange?.({visualInstruction:e.target.value})} rows={4} style={{padding:9,borderRadius:10,resize:'vertical'}}/></label>
  <button type="button" onClick={onRegenerateMedia} style={{padding:'10px 12px',borderRadius:12,border:'1px solid rgba(255,255,255,.15)',background:'rgba(255,255,255,.08)',color:'inherit'}}>Đổi B-roll / media scene này</button>
</aside>;
