import React from 'react';
import { Composition, registerRoot } from 'remotion';
import { Film } from './Film';
import { fps, frames } from './release.json';
registerRoot(() => (
  <Composition
    id="Launch"
    component={Film}
    width={1920}
    height={1080}
    fps={fps}
    durationInFrames={frames.end}
  />
));
