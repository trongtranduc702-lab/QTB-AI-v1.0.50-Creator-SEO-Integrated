import type {AiComposedScene, SceneComposition} from './scene-composer';
import type {StoryboardSceneScore} from './storyboard-qa';

export type SceneFixIntent = 'improve' | 'more-viral' | 'stronger-visual' | 'shorten-text' | 'change-broll' | 'calmer' | 'more-dynamic';

export interface SceneFixSuggestion { intent: SceneFixIntent; label: string; reason: string; priority: number; }
export interface SceneFixResult { scene: AiComposedScene; mediaRegenerationRequested: boolean; summary: string; }

const visualAlt = (scene: AiComposedScene): SceneComposition => {
  if (scene.composition === 'hero-typography') return 'media-split';
  if (scene.composition === 'media-fullbleed') return 'hero-typography';
  if (scene.archetype === 'data') return 'chart-stage';
  if (scene.archetype === 'comparison') return 'compare-split';
  return 'media-split';
};

export const suggestSceneFixes = (scene: AiComposedScene, score?: StoryboardSceneScore): SceneFixSuggestion[] => {
  const out: SceneFixSuggestion[] = [];
  if (!score || score.total < 78) out.push({intent:'improve',label:'Improve scene',reason:'QA score is below the preferred final-render threshold.',priority:100});
  if (score?.dimensions['visual-variety'] !== undefined && score.dimensions['visual-variety'] < 70) out.push({intent:'stronger-visual',label:'Use stronger visual',reason:'Composition is too similar to the previous scene.',priority:92});
  if (score?.dimensions['text-density'] !== undefined && score.dimensions['text-density'] < 75) out.push({intent:'shorten-text',label:'Shorten on-screen text',reason:'Visible text density is too high for the scene duration.',priority:90});
  if (score?.dimensions['media-relevance'] !== undefined && score.dimensions['media-relevance'] < 70) out.push({intent:'change-broll',label:'Change B-roll',reason:'Selected media is not relevant enough.',priority:88});
  if (scene.index === 0 || scene.archetype === 'hook') out.push({intent:'more-viral',label:'Make more viral',reason:'Strengthen the opening hook and early motion.',priority:80});
  out.push({intent:'more-dynamic',label:'More dynamic',reason:'Increase camera/motion energy while preserving readability.',priority:50});
  out.push({intent:'calmer',label:'Calmer',reason:'Reduce camera intensity for a more premium hold.',priority:40});
  return out.sort((a,b)=>b.priority-a.priority).slice(0,5);
};

export const applySceneFix = (scene: AiComposedScene, intent: SceneFixIntent): SceneFixResult => {
  let next: AiComposedScene = {...scene}; let mediaRegenerationRequested = false; let summary = '';
  switch(intent){
    case 'improve': next={...next,headlineMaxWords:Math.min(next.headlineMaxWords,9),visualInstruction:`${next.visualInstruction} Improvement: enforce one dominant idea and cleaner hierarchy.`,cameraIntensity:Math.min(next.cameraIntensity,1.25)}; summary='Tightened hierarchy, text density and motion.'; break;
    case 'more-viral': next={...next,archetype:next.index===0?'hook':next.archetype,composition:'hero-typography',headlineMaxWords:Math.min(next.headlineMaxWords,6),camera:next.camera==='none'?'push-in':next.camera,cameraIntensity:Math.max(1.05,next.cameraIntensity),motionInstruction:`${next.motionInstruction} Viral pass: front-load the visual beat in the first second.`}; summary='Stronger hook, shorter headline and faster opening beat.'; break;
    case 'stronger-visual': next={...next,composition:visualAlt(next),visualInstruction:`${next.visualInstruction} Replace decorative cards with one decisive visual subject.`}; summary='Changed composition to a more decisive visual structure.'; break;
    case 'shorten-text': next={...next,headlineMaxWords:Math.max(4,Math.min(next.headlineMaxWords,6))}; summary='Reduced visible headline word budget.'; break;
    case 'change-broll': mediaRegenerationRequested=true; next={...next,visualInstruction:`${next.visualInstruction} Request a new semantically closer B-roll/source-media candidate.`}; summary='Requested new B-roll for this scene only.'; break;
    case 'calmer': next={...next,cameraIntensity:Math.max(0,next.cameraIntensity*.65),camera:next.camera==='none'?'none':next.camera}; summary='Reduced camera intensity.'; break;
    case 'more-dynamic': next={...next,cameraIntensity:Math.min(2,Math.max(.9,next.cameraIntensity*1.2)),camera:next.camera==='none'?'drift':next.camera}; summary='Increased scene motion energy.'; break;
  }
  return {scene:next,mediaRegenerationRequested,summary};
};
