import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {SecuritySpatial60V2} from './SecuritySpatial60V2';

const Root: React.FC = () => (
  <Composition
    id="SecuritySpatial60V2"
    component={SecuritySpatial60V2}
    durationInFrames={1800}
    fps={30}
    width={480}
    height={1040}
  />
);

registerRoot(Root);
