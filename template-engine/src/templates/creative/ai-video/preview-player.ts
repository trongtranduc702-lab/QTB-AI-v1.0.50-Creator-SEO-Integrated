export interface PreviewSceneLike {
  index: number;
  durationFrames?: number;
  durationSeconds?: number;
  narration?: string;
}

export interface PreviewSceneRange {
  sceneIndex: number;
  startFrame: number;
  endFrame: number;
  durationFrames: number;
}

export interface PreviewPlayerModel {
  fps: number;
  totalFrames: number;
  totalSeconds: number;
  ranges: PreviewSceneRange[];
}

export interface PreviewCursor {
  frame: number;
  seconds: number;
  progress: number;
  sceneIndex: number;
  sceneLocalFrame: number;
  sceneProgress: number;
}

const safeFrames = (scene: PreviewSceneLike, fps: number) => {
  if (Number.isFinite(scene.durationFrames) && (scene.durationFrames ?? 0) > 0) return Math.max(1, Math.round(scene.durationFrames!));
  if (Number.isFinite(scene.durationSeconds) && (scene.durationSeconds ?? 0) > 0) return Math.max(1, Math.round(scene.durationSeconds! * fps));
  return Math.max(1, Math.round(3 * fps));
};

export const buildPreviewPlayerModel = (scenes: PreviewSceneLike[], fps = 30): PreviewPlayerModel => {
  const normalizedFps = Math.max(1, Math.round(fps));
  let cursor = 0;
  const ranges = scenes.map((scene) => {
    const durationFrames = safeFrames(scene, normalizedFps);
    const range = {sceneIndex: scene.index, startFrame: cursor, endFrame: cursor + durationFrames - 1, durationFrames};
    cursor += durationFrames;
    return range;
  });
  return {fps: normalizedFps, totalFrames: cursor, totalSeconds: cursor / normalizedFps, ranges};
};

export const resolvePreviewCursor = (model: PreviewPlayerModel, frame: number): PreviewCursor => {
  if (model.totalFrames <= 0) return {frame:0,seconds:0,progress:0,sceneIndex:0,sceneLocalFrame:0,sceneProgress:0};
  const clamped = Math.min(Math.max(0, Math.floor(frame)), model.totalFrames - 1);
  const range = model.ranges.find((item) => clamped >= item.startFrame && clamped <= item.endFrame) ?? model.ranges[model.ranges.length - 1];
  const sceneLocalFrame = Math.max(0, clamped - range.startFrame);
  return {
    frame: clamped,
    seconds: clamped / model.fps,
    progress: model.totalFrames <= 1 ? 1 : clamped / (model.totalFrames - 1),
    sceneIndex: range.sceneIndex,
    sceneLocalFrame,
    sceneProgress: range.durationFrames <= 1 ? 1 : sceneLocalFrame / (range.durationFrames - 1),
  };
};

export const seekFrameForScene = (model: PreviewPlayerModel, sceneIndex: number, progress = 0) => {
  const range = model.ranges.find((item) => item.sceneIndex === sceneIndex);
  if (!range) return 0;
  const p = Math.min(1, Math.max(0, progress));
  return range.startFrame + Math.round((range.durationFrames - 1) * p);
};

export const stepPreviewFrame = (model: PreviewPlayerModel, currentFrame: number, deltaFrames: number, loop = false) => {
  if (model.totalFrames <= 0) return 0;
  const next = currentFrame + deltaFrames;
  if (loop) return ((next % model.totalFrames) + model.totalFrames) % model.totalFrames;
  return Math.min(model.totalFrames - 1, Math.max(0, next));
};
