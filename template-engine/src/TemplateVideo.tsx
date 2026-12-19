import React from 'react';
import {AbsoluteFill, Audio, Freeze, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {ActualTemplateScene, renderInLayout} from './TemplatePreview';
import {framelessIntro} from './TramaiNewsAdditions';
import {CameraDirector} from './director/CameraDirector';
import type {CameraDirection, MotionMode, SceneRole, SceneTransition} from './director/types';
import {getTemplateLock, lockedCameraMove, lockedTransition} from './templates/templateLock';
import {normalizeTemplateData, type TemplateData} from './templates/templateContract';
import {Layout as MediaShowcaseLayout} from './templates/news/media-showcase/Layout';

export type TemplateVideoScene = {
  headline: string;
  body?: string;
  mediaSrc: string;
  imageSrc?: string;
  durationFrames: number;
  sceneRole?: SceneRole;
  camera?: CameraDirection;
  motionMode?: MotionMode;
  transition?: SceneTransition;
  includeMediaAudio?: boolean;
  cameraBaked?: boolean;
};

export type TemplateVideoProps = {
  templateId: string;
  scenes: TemplateVideoScene[];
  templateContractVersion?: number;
  qtbImageStoryboard?: boolean;
  qtbHoldFrame?: number;
  templateData?: TemplateData;
};

export const newsPhotoLeadFrames = (templateId:string) =>
  templateId.startsWith('news/') && !framelessIntro(templateId) && !['news/media-showcase','news/modern-news-canvas'].includes(templateId) ? 120 : 0;

const NewsImageStage: React.FC<{duration:number; leadFrames:number; children:React.ReactNode}> = ({duration,leadFrames,children}) => {
  const frame = useCurrentFrame();
  // News layouts otherwise spend several seconds animating headline panels before their media appears.
  // Start with the cards visible and let the scene use one continuous, gentle move.
  const motion = Math.max(0,Math.min(1,frame / Math.max(1,Math.min(45,duration-1))));
  const scale = 1 + .025 * motion * motion * (3 - 2 * motion);
  return (
    <AbsoluteFill style={{transform:`scale(${scale})`}}>
      {leadFrames ? <Freeze frame={leadFrames + frame}>{children}</Freeze> : children}
    </AbsoluteFill>
  );
};

const HoldScene: React.FC<{after?:number; children:React.ReactNode}> = ({after,children}) => {
  const frame = useCurrentFrame();
  return after !== undefined && frame > after ? <Freeze frame={after}>{children}</Freeze> : <>{children}</>;
};

const SceneContent: React.FC<{
  templateId: string;
  scene: TemplateVideoScene;
  index: number;
  sceneCount: number;
  publisher?: string;
  imageStoryboard?: boolean;
}> = ({templateId, scene, index, sceneCount, publisher, imageStoryboard}) => {
  const templateLock = getTemplateLock(templateId);
  const duration = Math.max(24, Math.round(scene.durationFrames || 30));
  const sceneRole: SceneRole = scene.sceneRole || (index === 0 ? 'hook' : index === sceneCount - 1 ? 'ending' : 'body');
  const lockedMove = lockedCameraMove(templateId, sceneRole, scene.camera?.move);
  const lockedSceneTransition = lockedTransition(templateId, sceneRole, scene.transition);
  const visual = (
    <ActualTemplateScene
      templateId={templateId}
      headline={scene.headline}
      body={scene.body}
      mediaSrc={scene.mediaSrc}
      imageSrc={scene.imageSrc}
      durationFrames={duration}
      sceneRole={sceneRole}
      publisher={publisher}
    />
  );
  const newsPhoto = imageStoryboard && templateId.startsWith('news/');
  const content = newsPhoto ? <NewsImageStage duration={duration} leadFrames={newsPhotoLeadFrames(templateId)}>{visual}</NewsImageStage> : visual;
  return (
    <>
      {scene.cameraBaked ? content : <CameraDirector
        camera={{...scene.camera, move: lockedMove, intensity: scene.camera?.intensity ?? 0.65, anchorX: scene.camera?.anchorX ?? 0.5, anchorY: scene.camera?.anchorY ?? 0.5}}
        motionMode={templateId.startsWith('news/') ? templateLock.motionMode : (scene.motionMode || templateLock.motionMode)}
        transition={lockedSceneTransition}
        durationInFrames={duration}
      >
        {visual}
      </CameraDirector>}
      {scene.includeMediaAudio === false ? null : <Audio src={staticFile(scene.mediaSrc)} />}
    </>
  );
};

export const TemplateVideo: React.FC<TemplateVideoProps> = ({templateId, scenes, templateData, qtbImageStoryboard, qtbHoldFrame}) => {
  const normalizedTemplateData = normalizeTemplateData(templateId, templateData);

  if (templateId === 'news/media-showcase' && !qtbImageStoryboard) {
    let mediaFrom = 0;
    return (
      <MediaShowcaseLayout
        slug="template-preview"
        headline={normalizedTemplateData.headline}
        publicationDate={normalizedTemplateData.publicationDate}
        bgMusic={null}
        showSubtitles={false}
      >
        {scenes.map((scene, index) => {
          const start = mediaFrom;
          const duration = Math.max(24, Math.round(scene.durationFrames || 30));
          mediaFrom += duration;
          return (
            <Sequence key={`${start}-${index}`} from={start} durationInFrames={duration} premountFor={15}>
              <HoldScene after={qtbHoldFrame}><SceneContent
                templateId={templateId}
                scene={scene}
                index={index}
                sceneCount={scenes.length}
                publisher={normalizedTemplateData.publisher}
                imageStoryboard={qtbImageStoryboard}
              /></HoldScene>
            </Sequence>
          );
        })}
      </MediaShowcaseLayout>
    );
  }

  let from = 0;
  return (
    <AbsoluteFill style={{backgroundColor: '#05070b'}}>
      {scenes.map((scene, index) => {
        const start = from;
        const duration = Math.max(24, Math.round(scene.durationFrames || 30));
        from += duration;
        return (
          <Sequence key={`${start}-${index}`} from={start} durationInFrames={duration} premountFor={15}>
            <HoldScene after={qtbHoldFrame}>{renderInLayout(
              templateId,
              <SceneContent templateId={templateId} scene={scene} index={index} sceneCount={scenes.length} imageStoryboard={qtbImageStoryboard} />,
              scene.headline,
              qtbImageStoryboard,
            )}</HoldScene>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
