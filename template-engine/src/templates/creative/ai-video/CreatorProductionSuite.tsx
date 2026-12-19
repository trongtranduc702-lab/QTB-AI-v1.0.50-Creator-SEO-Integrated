import React from 'react';
import type {AiVideoProductionPlan} from './production-plan';
import type {ReviewState,ReviewStatus} from './collaboration-review';
import type {ExportPresetId} from './export-presets';
import type {BatchQueueState} from './batch-generation';
import type {ProductionAnalyticsReport} from './production-analytics';
import {ProductionControlPanel} from './ProductionControlPanel';
import {CollaborationReviewPanel} from './CollaborationReviewPanel';
import {ExportPresetPanel} from './ExportPresetPanel';
import {BatchGenerationPanel} from './BatchGenerationPanel';
import {ProductionAnalyticsPanel} from './ProductionAnalyticsPanel';

export interface CreatorProductionSuiteProps {
  plan: AiVideoProductionPlan;
  review: ReviewState;
  exportPreset: ExportPresetId;
  durationSec: number;
  batch: BatchQueueState;
  analytics: ProductionAnalyticsReport;
  selectedScene?: number;
  onSelectScene?: (sceneIndex:number)=>void;
  onReviewStatusChange?: (commentId:string,status:ReviewStatus)=>void;
  onExportPresetChange?: (preset:ExportPresetId)=>void;
  onRetryBatch?: (jobId:string)=>void;
  onCancelBatch?: (jobId:string)=>void;
  onRerenderScene?: (sceneIndex:number)=>void;
}

export const CreatorProductionSuite:React.FC<CreatorProductionSuiteProps>=({
  plan,review,exportPreset,durationSec,batch,analytics,selectedScene=0,onSelectScene,onReviewStatusChange,onExportPresetChange,onRetryBatch,onCancelBatch,onRerenderScene,
})=> <div style={{display:'grid',gridTemplateColumns:'minmax(0,1.5fr) minmax(280px,.7fr)',gap:16,alignItems:'start'}}>
  <main style={{display:'grid',gap:16,minWidth:0}}>
    <ProductionControlPanel plan={plan} selectedScene={selectedScene} onSelectScene={onSelectScene} onRerenderScene={onRerenderScene}/>
    <ProductionAnalyticsPanel report={analytics} onSelectScene={onSelectScene}/>
    <BatchGenerationPanel state={batch} onRetry={onRetryBatch} onCancel={onCancelBatch}/>
  </main>
  <aside style={{display:'grid',gap:16,minWidth:0}}>
    <ExportPresetPanel value={exportPreset} durationSec={durationSec} onChange={onExportPresetChange}/>
    <CollaborationReviewPanel state={review} selectedSceneId={`scene-${selectedScene+1}`} onSelectScene={(id)=>{const match=id.match(/(\d+)$/);if(match)onSelectScene?.(Math.max(0,Number(match[1])-1));}} onStatusChange={onReviewStatusChange}/>
  </aside>
</div>;
