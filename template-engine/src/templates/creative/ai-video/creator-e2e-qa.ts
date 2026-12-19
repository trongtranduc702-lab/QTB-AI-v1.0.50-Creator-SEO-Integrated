import {buildAiVideoProductionPlan, type AiVideoProductionPlan} from './production-plan';
import {buildProductionAnalytics, type ProductionAnalyticsReport} from './production-analytics';
import {createTimelineState, effectiveClipFrames, timelineDurationFrames, type TimelineState} from './timeline-editor';
import {buildPreviewPlayerModel, type PreviewPlayerModel} from './preview-player';
import {createReviewState, type ReviewState} from './collaboration-review';
import {createCreatorWorkflowState, syncWorkflowContext, type CreatorWorkflowState} from './creator-workflow';
import {getCreatorExportPreset, safeContentRect, validateExportDuration, type ExportPresetId} from './export-presets';
import {mediaSequenceWarnings, type AiMediaCandidate} from './media-intelligence';
import {createStudioConfig} from './studio';
import type {AiVideoStylePreset} from './types';

export type CreatorE2ESeverity = 'error' | 'warning' | 'info';
export type CreatorE2EArea = 'source' | 'storyboard' | 'media' | 'preview' | 'timeline' | 'subtitle' | 'export' | 'workflow' | 'performance';

export interface CreatorE2EFinding {
  id: string;
  area: CreatorE2EArea;
  severity: CreatorE2ESeverity;
  message: string;
  sceneIndex?: number;
  suggestion?: string;
}

export interface CreatorE2EScenario {
  id: string;
  label: string;
  preset: AiVideoStylePreset;
  exportPreset: ExportPresetId;
  narrations: string[];
  sourceMediaByScene?: boolean[];
  mediaCandidates?: AiMediaCandidate[];
}

export interface CreatorE2EResult {
  scenarioId: string;
  label: string;
  score: number;
  passed: boolean;
  finalReady: boolean;
  findings: CreatorE2EFinding[];
  plan: AiVideoProductionPlan;
  analytics: ProductionAnalyticsReport;
  timeline: TimelineState;
  preview: PreviewPlayerModel;
  workflow: CreatorWorkflowState;
}

const words = (value:string) => value.trim().split(/\s+/).filter(Boolean).length;
const uniq = <T,>(items:T[]) => [...new Set(items)];
const severityPenalty = (severity:CreatorE2ESeverity) => severity === 'error' ? 22 : severity === 'warning' ? 8 : 1;

const add = (findings:CreatorE2EFinding[], finding:CreatorE2EFinding) => findings.push(finding);

const defaultFramesForPlan = (plan:AiVideoProductionPlan, fps=30) => plan.scenes.map((scene) => ({
  sceneIndex: scene.index,
  durationFrames: Math.max(1, Math.round(scene.quality.pacing.suggestedSeconds * fps)),
}));

const validateSafeZone = (exportPreset:ExportPresetId, findings:CreatorE2EFinding[]) => {
  const preset = getCreatorExportPreset(exportPreset);
  const safe = safeContentRect(preset);
  if (safe.width <= preset.width * .58 || safe.height <= preset.height * .58) {
    add(findings,{id:'safe-zone-too-small',area:'subtitle',severity:'error',message:`${preset.label} có vùng safe content quá nhỏ.`,suggestion:'Nới safe zone hoặc giảm caption scale trước khi export.'});
  }
  if (preset.captionScale < .78 || preset.captionScale > 1.08) {
    add(findings,{id:'caption-scale-outlier',area:'subtitle',severity:'warning',message:`Caption scale ${preset.captionScale} có nguy cơ khó đọc hoặc tràn safe zone.`,suggestion:'Giữ caption scale gần 0.9–1.0 cho social video.'});
  }
};

const validateStoryboard = (plan:AiVideoProductionPlan, findings:CreatorE2EFinding[]) => {
  const first = plan.scenes[0];
  if (!first) {
    add(findings,{id:'no-scenes',area:'storyboard',severity:'error',message:'Production plan không tạo được scene nào.'});
    return;
  }
  if (first.archetype !== 'hook' && first.quality.pacing.suggestedSeconds > 3.2) {
    add(findings,{id:'weak-opening',area:'storyboard',severity:'warning',sceneIndex:first.index,message:'3 giây đầu chưa đủ quyết đoán cho short-form.',suggestion:'Đổi scene đầu thành hook hoặc source-media reveal với một headline chính.'});
  }
  for (let i=1;i<plan.scenes.length;i++) {
    const prev=plan.scenes[i-1]; const current=plan.scenes[i];
    if (prev.composition===current.composition && prev.dominantElement===current.dominantElement) {
      add(findings,{id:`repeat-${current.index}`,area:'storyboard',severity:'warning',sceneIndex:current.index,message:'Hai scene liên tiếp lặp composition và dominant element.',suggestion:'Đổi composition/camera/media role trước khi thêm hiệu ứng trang trí.'});
    }
  }
  for (const scene of plan.scenes) {
    const count=words(scene.narration);
    const sec=scene.quality.pacing.suggestedSeconds;
    const density=count/Math.max(1,sec);
    if (density>5.8) add(findings,{id:`density-${scene.index}`,area:'subtitle',severity:'warning',sceneIndex:scene.index,message:`Narration density ${density.toFixed(1)} từ/giây dễ làm subtitle dày.`,suggestion:'Rút visible copy hoặc chia scene; narration có thể dài hơn chữ hiển thị.'});
  }
};

const validateMedia = (plan:AiVideoProductionPlan, findings:CreatorE2EFinding[]) => {
  for (const warning of mediaSequenceWarnings(plan.media)) add(findings,{id:`media-${findings.length}`,area:'media',severity:'warning',message:warning});
  for (const scene of plan.scenes) {
    const selection=plan.media.find((item)=>item.sceneIndex===scene.index);
    const requiresExternalMedia = ['image','video','browser','phone'].includes(scene.quality.media.kind);
    if (scene.quality.media.role!=='none' && requiresExternalMedia && !selection?.candidate && ['source-media','device-demo','montage'].includes(scene.archetype)) {
      add(findings,{id:`missing-media-${scene.index}`,area:'media',severity:'warning',sceneIndex:scene.index,message:'Scene cần media nhưng chưa có asset đủ liên quan.',suggestion:'Fallback sang graphic scene có chủ đích hoặc thêm B-roll/source evidence phù hợp.'});
    }
  }
};

const validatePreviewTimeline = (timeline:TimelineState, preview:PreviewPlayerModel, findings:CreatorE2EFinding[]) => {
  const timelineFrames=timelineDurationFrames(timeline);
  if (timelineFrames!==preview.totalFrames) add(findings,{id:'preview-timeline-drift',area:'preview',severity:'error',message:`Preview ${preview.totalFrames}f lệch Timeline ${timelineFrames}f.`,suggestion:'Dùng effective clip frames làm nguồn thời lượng duy nhất.'});
  if (timeline.clips.some((clip)=>effectiveClipFrames(clip)<6)) add(findings,{id:'micro-clip',area:'timeline',severity:'warning',message:'Có scene quá ngắn sau trim (<6 frames).',suggestion:'Clamp trim để scene còn đủ thời gian hiển thị/transition.'});
  const ids=timeline.clips.map((clip)=>clip.id);
  if (uniq(ids).length!==ids.length) add(findings,{id:'duplicate-clip-id',area:'timeline',severity:'error',message:'Timeline có clip id trùng nhau.'});
};

export const runCreatorE2EScenario = (scenario:CreatorE2EScenario):CreatorE2EResult => {
  const findings:CreatorE2EFinding[]=[];
  if (!scenario.narrations.length) add(findings,{id:'empty-source',area:'source',severity:'error',message:'Source không có narration để dựng video.'});
  if (scenario.narrations.some((line)=>!line.trim())) add(findings,{id:'blank-source-line',area:'source',severity:'warning',message:'Source có đoạn narration rỗng.'});

  const plan=buildAiVideoProductionPlan(scenario.narrations,{
    studio:createStudioConfig(scenario.preset),
    mediaCandidates:scenario.mediaCandidates ?? [],
    sourceMediaByScene:scenario.sourceMediaByScene,
  });
  validateStoryboard(plan,findings);
  validateMedia(plan,findings);

  const timeline=createTimelineState(defaultFramesForPlan(plan),30);
  const preview=buildPreviewPlayerModel(timeline.clips.map((clip)=>({index:clip.sceneIndex,durationFrames:effectiveClipFrames(clip)})),timeline.fps);
  validatePreviewTimeline(timeline,preview,findings);
  validateSafeZone(scenario.exportPreset,findings);

  const review:ReviewState=createReviewState();
  const analytics=buildProductionAnalytics({storyboard:plan.storyboardQa,failedAssetCount:plan.media.filter((item)=>item.candidate===null && plan.scenes[item.sceneIndex]?.quality.media.role!=='none').length});
  const context={plan,timeline,review,analytics,exportPreset:scenario.exportPreset};
  const workflow=syncWorkflowContext(createCreatorWorkflowState(context),context);

  const duration=timelineFramesToSeconds(timeline);
  const durationCheck=validateExportDuration(getCreatorExportPreset(scenario.exportPreset),duration);
  if (!durationCheck.ok) add(findings,{id:'duration-limit',area:'export',severity:'error',message:durationCheck.warning ?? 'Video vượt giới hạn preset export.'});
  if (workflow.previewFrame<0 || workflow.previewFrame>=Math.max(1,preview.totalFrames)) add(findings,{id:'preview-frame-out-of-range',area:'workflow',severity:'error',message:'Workflow preview frame nằm ngoài timeline.'});
  if (workflow.selectedScene!==timeline.clips[0]?.sceneIndex) add(findings,{id:'selection-sync',area:'workflow',severity:'warning',message:'Scene selection ban đầu không sync clip đầu timeline.'});

  const hardErrors=findings.filter((item)=>item.severity==='error').length;
  const penalty=findings.reduce((sum,item)=>sum+severityPenalty(item.severity),0);
  const score=Math.max(0,Math.min(100,Math.round(analytics.score-penalty*.35)));
  const finalReady=analytics.readyForFinal && plan.readyForFinalRender && hardErrors===0;
  return {scenarioId:scenario.id,label:scenario.label,score,passed:hardErrors===0,finalReady,findings,plan,analytics,timeline,preview,workflow};
};

export const timelineFramesToSeconds=(timeline:TimelineState)=>timelineDurationFrames(timeline)/Math.max(1,timeline.fps);

export const CREATOR_E2E_TEST_PACK:CreatorE2EScenario[]=[
  {
    id:'short-viral-text',label:'Short viral text',preset:'viral',exportPreset:'tiktok',
    narrations:['Bạn đang mất thời gian vì bước này.', 'Chỉ cần đổi quy trình này, thời gian xử lý giảm 42%.', 'Đây là ba bước để làm ngay hôm nay.'],
  },
  {
    id:'article-cinematic',label:'Long article cinematic',preset:'cinematic',exportPreset:'youtube',
    narrations:['Một thay đổi nhỏ trong cách nhóm sản phẩm ra quyết định có thể tạo khác biệt rất lớn.', 'Trong quý vừa rồi, nhóm thử nghiệm đã rút ngắn chu kỳ phản hồi từ nhiều ngày xuống còn vài giờ.', 'Kết quả không đến từ việc thêm công cụ, mà từ việc đưa bằng chứng vào đúng thời điểm ra quyết định.', 'Cuối cùng, quy trình mới giúp nhóm tập trung vào tín hiệu quan trọng thay vì nhiều dashboard rời rạc.'],
  },
  {
    id:'device-tech-source',label:'Tech demo with source media',preset:'tech',exportPreset:'shorts',sourceMediaByScene:[true,true,true],
    narrations:['Đây là dashboard mới trên điện thoại.', 'Mở phần analytics để xem dữ liệu realtime và so sánh hai phiên bản.', 'Sau đó xuất báo cáo chỉ bằng một thao tác.'],
    mediaCandidates:[
      {id:'phone-dashboard',kind:'phone',path:'demo://phone-dashboard',tags:['dashboard','điện thoại','analytics','realtime'],hasText:true,subjectPosition:'center'},
      {id:'chart-compare',kind:'chart',path:'demo://chart-compare',tags:['dữ liệu','so sánh','analytics'],hasText:true},
      {id:'browser-export',kind:'browser',path:'demo://browser-export',tags:['xuất','báo cáo','dashboard'],hasText:true},
    ],
  },
  {
    id:'media-poor-source',label:'Text source with weak media pool',preset:'minimal',exportPreset:'reels',
    narrations:['Ba nguyên tắc để xây một hệ thống đáng tin cậy.', 'Nguyên tắc đầu tiên là giảm phụ thuộc vào trạng thái ẩn.', 'Nguyên tắc thứ hai là kiểm tra lỗi trước khi người dùng gặp lỗi.', 'Nguyên tắc cuối cùng là giữ trải nghiệm đơn giản.'],
    mediaCandidates:[{id:'unrelated',kind:'image',path:'demo://unrelated',tags:['phong cảnh','du lịch']}],
  },
  {
    id:'data-heavy',label:'Data heavy explainer',preset:'editorial',exportPreset:'square',
    narrations:['Kết quả quý này tăng 38% so với cùng kỳ.', 'Tỉ lệ giữ chân tăng từ 61% lên 74%, trong khi thời gian phản hồi giảm 27%.', 'Ba chỉ số này cho thấy tăng trưởng đến từ chất lượng trải nghiệm chứ không chỉ lượng truy cập.'],
    mediaCandidates:[{id:'growth-chart',kind:'chart',path:'demo://growth',tags:['38%','61%','74%','tăng trưởng','chỉ số'],hasText:true}],
  },
];

export const runCreatorE2ETestPack = (scenarios:readonly CreatorE2EScenario[]=CREATOR_E2E_TEST_PACK) => {
  const results=scenarios.map(runCreatorE2EScenario);
  const errors=results.flatMap((result)=>result.findings.filter((item)=>item.severity==='error').map((item)=>`${result.scenarioId}: ${item.message}`));
  const warnings=results.flatMap((result)=>result.findings.filter((item)=>item.severity==='warning').map((item)=>`${result.scenarioId}: ${item.message}`));
  return {
    passed:errors.length===0,
    score:results.length?Math.round(results.reduce((sum,item)=>sum+item.score,0)/results.length):0,
    errors,
    warnings,
    results,
  };
};
