import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {SecuritySpatial60} from './SecuritySpatial60';

const Root: React.FC = () => (
  <Composition
    id="SecuritySpatial60"
    component={SecuritySpatial60}
    durationInFrames={1800}
    fps={30}
    width={1080}
    height={1920}
  />
);

registerRoot(Root);

