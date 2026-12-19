import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {TemplatePreview, type TemplatePreviewProps} from './TemplatePreview';

export const TemplatePreviewRoot: React.FC = () => (
  <Composition
    id="TemplatePreview"
    component={TemplatePreview}
    durationInFrames={150}
    fps={30}
    width={1080}
    height={1920}
    defaultProps={{templateId: 'creative/free-style'} satisfies TemplatePreviewProps}
  />
);

registerRoot(TemplatePreviewRoot);
