import type {AiComposedScene, SceneComposition} from './scene-composer';
import type {CameraMove} from './types';

export interface SceneInspectorPatch {
  composition?: SceneComposition;
  camera?: CameraMove;
  cameraIntensity?: number;
  headlineMaxWords?: number;
  visualInstruction?: string;
  motionInstruction?: string;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export const patchSceneFromInspector = (scene: AiComposedScene, patch: SceneInspectorPatch): AiComposedScene => ({
  ...scene,
  ...(patch.composition ? {composition: patch.composition} : {}),
  ...(patch.camera ? {camera: patch.camera} : {}),
  ...(patch.cameraIntensity === undefined ? {} : {cameraIntensity: clamp(patch.cameraIntensity, 0, 2)}),
  ...(patch.headlineMaxWords === undefined ? {} : {headlineMaxWords: Math.round(clamp(patch.headlineMaxWords, 3, 16))}),
  ...(patch.visualInstruction === undefined ? {} : {visualInstruction: patch.visualInstruction.trim().slice(0, 500)}),
  ...(patch.motionInstruction === undefined ? {} : {motionInstruction: patch.motionInstruction.trim().slice(0, 500)}),
});

export const updateSceneAt = (scenes: readonly AiComposedScene[], sceneIndex: number, patch: SceneInspectorPatch): AiComposedScene[] =>
  scenes.map((scene) => scene.index === sceneIndex ? patchSceneFromInspector(scene, patch) : scene);
