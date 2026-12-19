import type {SceneArchetype} from './types';

export type MediaFallbackKind = 'source-media' | 'generated-backdrop' | 'kinetic-typography' | 'diagram' | 'data-visual' | 'ambient-gradient';

export interface MediaFallbackDecision {
  sceneIndex: number;
  kind: MediaFallbackKind;
  degraded: boolean;
  reason: string;
}

export const chooseMediaFallback = (input: {
  sceneIndex: number;
  archetype: SceneArchetype;
  hasPrimaryMedia: boolean;
  hasSourceMedia?: boolean;
  hasNumericData?: boolean;
}): MediaFallbackDecision => {
  if (input.hasPrimaryMedia) return {sceneIndex:input.sceneIndex,kind:'source-media',degraded:false,reason:'Primary media available.'};
  if (input.hasSourceMedia) return {sceneIndex:input.sceneIndex,kind:'source-media',degraded:false,reason:'Fallback to source-provided media.'};
  if ((input.archetype==='data'||input.archetype==='comparison') && input.hasNumericData) return {sceneIndex:input.sceneIndex,kind:'data-visual',degraded:false,reason:'Render data-driven visual instead of unrelated B-roll.'};
  if (input.archetype==='diagram'||input.archetype==='process'||input.archetype==='timeline') return {sceneIndex:input.sceneIndex,kind:'diagram',degraded:false,reason:'Use semantic diagram fallback.'};
  if (input.archetype==='hook'||input.archetype==='kinetic-text') return {sceneIndex:input.sceneIndex,kind:'kinetic-typography',degraded:false,reason:'Typography is stronger than weak generic B-roll.'};
  if (input.archetype==='emotional-hold') return {sceneIndex:input.sceneIndex,kind:'ambient-gradient',degraded:true,reason:'Use restrained ambient treatment until suitable media exists.'};
  return {sceneIndex:input.sceneIndex,kind:'generated-backdrop',degraded:true,reason:'No relevant media found; use neutral generated backdrop rather than unrelated footage.'};
};

export const mediaFallbackWarnings = (decisions: MediaFallbackDecision[]) => decisions
  .filter((decision)=>decision.degraded)
  .map((decision)=>`Scene ${decision.sceneIndex + 1}: ${decision.reason}`);
