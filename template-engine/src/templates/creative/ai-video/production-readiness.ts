import type {CreatorWorkflowState} from './creator-workflow';
import type {RecoveryInspection} from './project-recovery';
import type {RenderJobQueue} from './render-job-orchestrator';
import {renderQueueSummary} from './render-job-orchestrator';
import type {MediaFallbackDecision} from './media-fallback';
import {mediaFallbackWarnings} from './media-fallback';

export interface ProductionReadinessReport {
  score: number;
  ready: boolean;
  blockers: string[];
  warnings: string[];
  checks: Array<{id:string;label:string;ok:boolean;detail:string}>;
}

export const buildProductionReadiness = (input: {
  workflow: CreatorWorkflowState;
  recovery: RecoveryInspection;
  renderQueue: RenderJobQueue;
  mediaFallbacks?: MediaFallbackDecision[];
  previewHealthy?: boolean;
}): ProductionReadinessReport => {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const queue = renderQueueSummary(input.renderQueue);
  if (input.workflow.exportBlockedReasons.length) blockers.push(...input.workflow.exportBlockedReasons);
  if (input.previewHealthy === false) blockers.push('Preview hiện đang lỗi; cần retry trước Final Export.');
  if (input.recovery.state === 'corrupt') blockers.push('Autosave recovery bị corrupt.');
  if (queue.failed > 0) blockers.push(`${queue.failed} render job đã fail hết retry.`);
  if (queue.running > 0 || queue.queued > 0) warnings.push(`${queue.running + queue.queued} render job chưa hoàn tất.`);
  if (input.workflow.dirtySceneIds.length) warnings.push(`${input.workflow.dirtySceneIds.length} scene chưa được render lại.`);
  if (input.recovery.state === 'dirty' || input.recovery.state === 'recoverable') warnings.push(input.recovery.message);
  warnings.push(...mediaFallbackWarnings(input.mediaFallbacks ?? []));
  const penalty = Math.min(100, blockers.length * 28 + warnings.length * 6);
  const score = Math.max(0, 100 - penalty);
  const checks = [
    {id:'preview',label:'Preview',ok:input.previewHealthy!==false,detail:input.previewHealthy===false?'Preview error':'Preview healthy'},
    {id:'autosave',label:'Autosave',ok:input.recovery.state!=='corrupt',detail:input.recovery.message},
    {id:'render-queue',label:'Render queue',ok:queue.failed===0,detail:`${queue.completed}/${queue.total} completed · ${queue.running} running`},
    {id:'export-gate',label:'Final export gate',ok:input.workflow.exportBlockedReasons.length===0,detail:input.workflow.exportBlockedReasons.length?'Blocked':'Ready'},
  ];
  return {score,ready:blockers.length===0 && queue.running===0 && queue.queued===0,blockers:[...new Set(blockers)],warnings:[...new Set(warnings)],checks};
};
