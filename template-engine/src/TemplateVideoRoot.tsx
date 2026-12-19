import React from 'react';
import {CreatorSkill, type CreatorSkillProps} from './CreatorSkill';
import {CalculateMetadataFunction, Composition, registerRoot} from 'remotion';
import {PaperCut, PAPER_FPS, type PaperCutProps} from './templates/creative/paper-cut/PaperCut';
import {TemplateVideo, newsPhotoLeadFrames, type TemplateVideoProps} from './TemplateVideo';

const defaultProps: TemplateVideoProps = {
  templateId: 'news/media-showcase',
  templateContractVersion: 1,
  templateData: {
    headline: 'NHỊP SỐNG MỚI QUA NHỮNG KHUNG HÌNH NỔI BẬT',
    publicationDate: '30.08.2026',
    publisher: 'QTB.AI NEWS',
  },
  scenes: [{headline: 'QTB.AI', body: 'Template renderer', mediaSrc: 'template-preview/empty.mp4', durationFrames: 150}],
};

const calculateMetadata: CalculateMetadataFunction<TemplateVideoProps> = ({props}) => ({
  // A news photo scene starts past the template's entrance animation. The renderer
  // exports only storyboard frames, while Remotion's internal clock has this extra room.
  durationInFrames: Math.max(24, props.scenes.reduce((sum, scene) => sum + Math.max(24, Math.round(scene.durationFrames || 30)), 0))
    + (props.qtbImageStoryboard ? newsPhotoLeadFrames(props.templateId) : 0),
  props,
});

const paperDefaults: PaperCutProps = {orientation:'9:16',scenes:[{motif:'coast',durationFrames:PAPER_FPS*10}]};
const skillDefaults: CreatorSkillProps = {
  orientation:'9:16',style:{effect:'paper',layout:'split',colors:['#f3e1cb','#493749','#ba5e47']},
  scenes:[{headline:'Một câu chuyện qua từng khung hình',durationFrames:90}],
};
const Root: React.FC = () => (
  <>
  <Composition
    id="TemplateVideo"
    component={TemplateVideo}
    durationInFrames={150}
    fps={30}
    width={1080}
    height={1920}
    defaultProps={defaultProps}
    calculateMetadata={calculateMetadata}
  />
  <Composition id="CreatorSkill" component={CreatorSkill} durationInFrames={90} fps={30} width={720} height={1280}
    defaultProps={skillDefaults} calculateMetadata={({props}) => ({
      durationInFrames:props.scenes.reduce((total,scene)=>total+scene.durationFrames,0),
      width:props.orientation==='16:9'?1280:720,
      height:props.orientation==='16:9'?720:1280,
      props,
    })}
  />
  <Composition id="PaperCut" component={PaperCut} durationInFrames={PAPER_FPS*10} fps={PAPER_FPS}
    width={720} height={1280} defaultProps={paperDefaults}
    calculateMetadata={({props}) => ({
      fps:props.fps ?? PAPER_FPS,
      durationInFrames:props.scenes.reduce((total,scene)=>total+scene.durationFrames,0),
      width:props.orientation==='16:9'?1280:720,
      height:props.orientation==='16:9'?720:1280,
      props,
    })}
  />
  </>
);

registerRoot(Root);
