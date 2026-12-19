import React from 'react';
import type {AiVideoProductionPlan} from './production-plan';
import type {ReviewState} from './collaboration-review';
import type {ExportPresetId} from './export-presets';
import type {BatchQueueState} from './batch-generation';
import type {ProductionAnalyticsReport} from './production-analytics';
import type {TimelineState, TimelineTransition} from './timeline-editor';
import type {VersionHistoryState} from './version-history';
import type {SceneInspectorPatch} from './scene-inspector';
import type {SceneFixIntent} from './scene-fix';
import type {CreatorWorkflowState, CreatorWorkspaceSurface} from './creator-workflow';
import {canFinalExport} from './creator-workflow';
import {RealPreviewPlayer} from './RealPreviewPlayer';
import {TimelineEditor} from './TimelineEditor';
import {SceneInspector} from './SceneInspector';
import {SceneFixPanel} from './SceneFixPanel';
import {ProductionAnalyticsPanel} from './ProductionAnalyticsPanel';
import {AssetLibraryPanel} from './AssetLibraryPanel';
import {VersionHistoryPanel} from './VersionHistoryPanel';
import {CollaborationReviewPanel} from './CollaborationReviewPanel';
import {ExportPresetPanel} from './ExportPresetPanel';
import {BatchGenerationPanel} from './BatchGenerationPanel';
import type {AssetLibraryState} from './asset-library';
import type {FinalQualityGateReport} from './final-quality-gate';
import {FinalQualityGatePanel} from './FinalQualityGatePanel';
import type {ProductionReadinessReport} from './production-readiness';
import {ProductionReadinessPanel} from './ProductionReadinessPanel';
import type {CreatorRuntimeHealth} from './runtime-health';
import {RuntimeHealthPanel} from './RuntimeHealthPanel';
import type {ProductionInfrastructureReport} from './production-infrastructure';
import {InfrastructureHealthPanel} from './InfrastructureHealthPanel';

export interface CreatorEditorWorkspaceProps<TSnapshot> {
  plan: AiVideoProductionPlan;
  workflow: CreatorWorkflowState;
  timeline: TimelineState;
  review: ReviewState;
  exportPreset: ExportPresetId;
  batch: BatchQueueState;
  analytics: ProductionAnalyticsReport;
  assets: AssetLibraryState;
  history: VersionHistoryState<TSnapshot>;
  playing?: boolean;
  onWorkflowChange?: (patch: Partial<CreatorWorkflowState>) => void;
  onSelectScene?: (sceneIndex: number) => void;
  onFrameChange?: (frame: number) => void;
  onPlayingChange?: (playing: boolean) => void;
  onScenePatch?: (sceneIndex: number, patch: SceneInspectorPatch) => void;
  onSceneFix?: (sceneIndex: number, intent: SceneFixIntent) => void;
  onRegenerateMedia?: (sceneIndex: number) => void;
  onReorder?: (from: number, to: number) => void;
  onTrim?: (id: string, start: number, end: number) => void;
  onTransition?: (id: string, transition: TimelineTransition) => void;
  onMute?: (id: string, muted: boolean) => void;
  onSolo?: (id: string, solo: boolean) => void;
  onExportPresetChange?: (preset: ExportPresetId) => void;
  onRetryBatch?: (jobId: string) => void;
  onCancelBatch?: (jobId: string) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onRestore?: (id: string) => void;
  renderScene?: (sceneIndex: number, sceneLocalFrame: number) => React.ReactNode;
  previewStatus?: 'idle' | 'loading' | 'ready' | 'error';
  previewError?: string;
  onRetryPreview?: () => void;
  finalQuality?: FinalQualityGateReport;
  productionReadiness?: ProductionReadinessReport;
  runtimeHealth?: CreatorRuntimeHealth;
  infrastructureHealth?: ProductionInfrastructureReport;
}

const surfaces: Array<{id: CreatorWorkspaceSurface; label: string}> = [
  {id:'scene',label:'Scene'}, {id:'assets',label:'Media'}, {id:'analytics',label:'QA'}, {id:'review',label:'Review'},
  {id:'quality',label:'Final QA'}, {id:'readiness',label:'Ready'}, {id:'runtime',label:'Runtime'}, {id:'export',label:'Export'}, {id:'batch',label:'Batch'}, {id:'history',label:'History'},
];

export function CreatorEditorWorkspace<TSnapshot>(props: CreatorEditorWorkspaceProps<TSnapshot>) {
  const {plan,workflow,timeline,review,exportPreset,batch,analytics,assets,history} = props;
  const scene = plan.scenes.find((item) => item.index === workflow.selectedScene) ?? plan.scenes[0];
  const score = plan.storyboardQa.sceneScores.find((item) => item.sceneIndex === scene?.index);
  const selectedClipId = timeline.clips.find((clip) => clip.sceneIndex === workflow.selectedScene)?.id;
  const durationSec = timeline.clips.reduce((sum,clip)=>sum+Math.max(1,clip.durationFrames-clip.trimStartFrames-clip.trimEndFrames),0)/Math.max(1,timeline.fps);
  const setSurface = (activeSurface:CreatorWorkspaceSurface) => props.onWorkflowChange?.({activeSurface,mobilePanelOpen:true});
  const panel = (() => {
    if (!scene) return <div className="qtb-empty">Chưa có scene để chỉnh.</div>;
    switch (workflow.activeSurface) {
      case 'assets': return <AssetLibraryPanel state={assets}/>;
      case 'analytics': return <ProductionAnalyticsPanel report={analytics} onSelectScene={props.onSelectScene}/>;
      case 'review': return <CollaborationReviewPanel state={review} selectedSceneId={`scene-${scene.index}`} onSelectScene={(id)=>{const m=id.match(/(\d+)$/);if(m)props.onSelectScene?.(Math.max(0,Number(m[1])));}}/>;
      case 'quality': return props.finalQuality ? <FinalQualityGatePanel report={props.finalQuality}/> : <div className="qtb-empty">Chưa có Final Quality report.</div>;
      case 'readiness': return props.productionReadiness ? <ProductionReadinessPanel report={props.productionReadiness}/> : <div className="qtb-empty">Chưa có Production Readiness report.</div>;
      case 'runtime': return (props.runtimeHealth || props.infrastructureHealth) ? <div style={{display:'grid',gap:14}}>{props.runtimeHealth&&<RuntimeHealthPanel health={props.runtimeHealth}/>} {props.infrastructureHealth&&<InfrastructureHealthPanel report={props.infrastructureHealth}/>}</div> : <div className="qtb-empty">Chưa có Runtime Health report.</div>;
      case 'export': return <><ExportPresetPanel value={exportPreset} durationSec={durationSec} onChange={props.onExportPresetChange}/>{!canFinalExport(workflow)&&<div className="qtb-gate"><b>Chưa thể Final Export</b>{workflow.exportBlockedReasons.map((reason)=><div key={reason}>• {reason}</div>)}</div>}</>;
      case 'batch': return <BatchGenerationPanel state={batch} onRetry={props.onRetryBatch} onCancel={props.onCancelBatch}/>;
      case 'history': return <VersionHistoryPanel state={history} onUndo={props.onUndo} onRedo={props.onRedo} onRestore={props.onRestore}/>;
      default: return <div style={{display:'grid',gap:14}}><SceneInspector scene={scene} onChange={(patch)=>props.onScenePatch?.(scene.index,patch)} onRegenerateMedia={()=>props.onRegenerateMedia?.(scene.index)}/><SceneFixPanel scene={scene} score={score} onApply={(intent)=>props.onSceneFix?.(scene.index,intent)}/></div>;
    }
  })();

  return <section className="qtb-editor" aria-label="QTB AI video creator editor">
    <style>{`
      .qtb-editor{--line:rgba(255,255,255,.09);--panel:rgba(255,255,255,.035);color:#f6f7fb;font-family:Inter,system-ui,sans-serif;display:grid;gap:12px;min-width:0}
      .qtb-editor button,.qtb-editor input,.qtb-editor select,.qtb-editor textarea{font:inherit}
      .qtb-editor__bar{display:flex;align-items:center;gap:8px;overflow-x:auto;padding:2px 0 4px;scrollbar-width:none}
      .qtb-editor__bar button{white-space:nowrap;border:1px solid var(--line);background:transparent;color:inherit;border-radius:999px;padding:8px 11px}
      .qtb-editor__bar button[aria-pressed=true]{background:rgba(255,255,255,.11);border-color:rgba(255,255,255,.22)}
      .qtb-editor__layout{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(300px,.72fr);gap:14px;align-items:start;min-width:0}
      .qtb-editor__main,.qtb-editor__side{display:grid;gap:12px;min-width:0}
      .qtb-editor__card{border:1px solid var(--line);background:var(--panel);border-radius:18px;padding:12px;min-width:0}
      .qtb-editor__status{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;font-size:12px;opacity:.8}
      .qtb-gate{margin-top:10px;padding:10px;border:1px solid rgba(255,190,90,.25);border-radius:12px;background:rgba(255,190,90,.06);font-size:12px;display:grid;gap:4px}
      .qtb-empty{padding:24px;text-align:center;opacity:.62}
      @media(max-width:860px){.qtb-editor__layout{grid-template-columns:1fr}.qtb-editor__side{order:3}.qtb-editor__card{border-radius:16px}.qtb-editor__side[data-open=false]{display:none}}
      @media(max-width:560px){.qtb-editor{gap:8px}.qtb-editor__card{padding:9px;border-left:0;border-right:0;border-radius:0}.qtb-editor__bar{position:sticky;top:0;z-index:5;background:rgba(10,11,15,.92);backdrop-filter:blur(14px);padding:8px}.qtb-editor__status{padding:0 8px}.qtb-editor__layout{gap:8px}}
    `}</style>
    <div className="qtb-editor__status"><span><b>Creator</b> · Scene {scene ? scene.index+1 : 0}/{plan.scenes.length} · QA {analytics.score}/100</span><span>{workflow.dirtySceneIds.length ? `${workflow.dirtySceneIds.length} scene chưa render lại` : 'Đã đồng bộ'}</span></div>
    <nav className="qtb-editor__bar" aria-label="Creator tools">{surfaces.map((item)=><button key={item.id} type="button" aria-pressed={workflow.activeSurface===item.id} onClick={()=>setSurface(item.id)}>{item.label}</button>)}</nav>
    <div className="qtb-editor__layout">
      <main className="qtb-editor__main">
        <div className="qtb-editor__card"><RealPreviewPlayer scenes={timeline.clips.map((clip)=>({index:clip.sceneIndex,durationFrames:Math.max(1,clip.durationFrames-clip.trimStartFrames-clip.trimEndFrames)}))} fps={timeline.fps} frame={workflow.previewFrame} playing={props.playing} onFrameChange={props.onFrameChange} onPlayingChange={props.onPlayingChange} renderScene={props.renderScene} status={props.previewStatus ?? 'ready'} errorMessage={props.previewError} onRetry={props.onRetryPreview}/></div>
        <div className="qtb-editor__card"><TimelineEditor state={timeline} selectedId={selectedClipId} onSelect={(id)=>{const clip=timeline.clips.find((item)=>item.id===id);if(clip)props.onSelectScene?.(clip.sceneIndex)}} onReorder={props.onReorder} onTrim={props.onTrim} onTransition={props.onTransition} onMute={props.onMute} onSolo={props.onSolo}/></div>
      </main>
      <aside className="qtb-editor__side" data-open={workflow.mobilePanelOpen || workflow.activeSurface!=='preview'}><div className="qtb-editor__card">{panel}</div></aside>
    </div>
  </section>;
}
