import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {AiBusiness60} from './AiBusiness60';

const Root: React.FC = () => (
  <Composition
    id="AiBusiness60"
    component={AiBusiness60}
    durationInFrames={1800}
    fps={30}
    width={1080}
    height={1920}
  />
);

registerRoot(Root);
