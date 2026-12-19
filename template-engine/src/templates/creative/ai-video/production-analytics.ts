import type {StoryboardQaReport, StoryboardSceneScore} from './storyboard-qa';

export type ProductionMetric =
  | 'hook'
  | 'pacing'
  | 'visual-variety'
  | 'media-relevance'
  | 'text-density'
  | 'continuity'
  | 'audio-balance'
  | 'render-efficiency';

export interface ProductionAnalyticsInput {
  storyboard: StoryboardQaReport;
  audioWarningCount?: number;
  renderReuseRatio?: number;
  renderWarningCount?: number;
  failedAssetCount?: number;
}

export interface ProductionMetricScore {
  metric: ProductionMetric;
  score: number;
  weight: number;
  reason: string;
}

export interface ScenePriority {
  sceneIndex: number;
  score: number;
  priority: 'critical' | 'high' | 'medium' | 'healthy';
  topIssue?: string;
  suggestion?: string;
}

export interface ProductionAnalyticsReport {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D';
  readyForFinal: boolean;
  metrics: ProductionMetricScore[];
  scenePriorities: ScenePriority[];
  topActions: string[];
}

const clamp=(value:number)=>Math.max(0,Math.min(100,Math.round(value)));
const avg=(items:number[],fallback=0)=>items.length?items.reduce((a,b)=>a+b,0)/items.length:fallback;

const dimensionAverage=(scenes:StoryboardSceneScore[],dimension:keyof StoryboardSceneScore['dimensions'])=>clamp(avg(scenes.map((scene)=>scene.dimensions[dimension])));

const gradeFor=(score:number):ProductionAnalyticsReport['grade']=>score>=90?'A':score>=80?'B':score>=68?'C':'D';

export const buildProductionAnalytics=(input:ProductionAnalyticsInput):ProductionAnalyticsReport=>{
  const scenes=input.storyboard.sceneScores;
  const audioWarnings=Math.max(0,input.audioWarningCount??0);
  const renderWarnings=Math.max(0,input.renderWarningCount??0);
  const failedAssets=Math.max(0,input.failedAssetCount??0);
  const reuse=Math.max(0,Math.min(1,input.renderReuseRatio??0));

  const metrics:ProductionMetricScore[]=[
    {metric:'hook',score:dimensionAverage(scenes,'hook'),weight:.18,reason:'Opening strength and first-seconds clarity.'},
    {metric:'pacing',score:dimensionAverage(scenes,'pacing'),weight:.15,reason:'Scene duration and cut cadence.'},
    {metric:'visual-variety',score:dimensionAverage(scenes,'visual-variety'),weight:.14,reason:'Composition and dominant-element variation.'},
    {metric:'media-relevance',score:clamp(dimensionAverage(scenes,'media-relevance')-failedAssets*12),weight:.14,reason:'B-roll/source-media fit and asset availability.'},
    {metric:'text-density',score:dimensionAverage(scenes,'text-density'),weight:.11,reason:'Visible copy load versus scene duration.'},
    {metric:'continuity',score:dimensionAverage(scenes,'continuity'),weight:.08,reason:'Transition continuity between adjacent scenes.'},
    {metric:'audio-balance',score:clamp(96-audioWarnings*12),weight:.10,reason:'Voice/music/SFX warnings.'},
    {metric:'render-efficiency',score:clamp(78+reuse*22-renderWarnings*10),weight:.10,reason:'Smart rerender reuse and render preflight warnings.'},
  ];

  const score=clamp(metrics.reduce((sum,item)=>sum+item.score*item.weight,0));
  const scenePriorities:ScenePriority[]=scenes
    .map((scene)=>({
      sceneIndex:scene.sceneIndex,
      score:scene.total,
      priority:(scene.total<55?'critical':scene.total<70?'high':scene.total<82?'medium':'healthy') as ScenePriority['priority'],
      topIssue:scene.issues[0],
      suggestion:scene.suggestions[0],
    }))
    .sort((a,b)=>a.score-b.score);

  const weakMetrics=[...metrics].sort((a,b)=>a.score-b.score).filter((metric)=>metric.score<82);
  const topActions:string[]=[];
  for(const scene of scenePriorities.filter((item)=>item.priority!=='healthy').slice(0,3)) {
    topActions.push(`Scene ${scene.sceneIndex+1}: ${scene.suggestion??scene.topIssue??'Improve scene quality.'}`);
  }
  for(const metric of weakMetrics) {
    if(topActions.length>=5) break;
    topActions.push(`Improve ${metric.metric}: ${metric.reason}`);
  }

  const readyForFinal=score>=82 && !scenePriorities.some((item)=>item.priority==='critical') && failedAssets===0;
  return {score,grade:gradeFor(score),readyForFinal,metrics,scenePriorities,topActions};
};

export const productionScoreColorHint=(score:number)=>score>=90?'excellent':score>=80?'good':score>=68?'warning':'critical';
