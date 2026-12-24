import React, { useEffect, useState } from 'react';
import {
  Composition,
  registerRoot,
  staticFile,
  useCurrentFrame,
  useDelayRender,
  useVideoConfig,
} from 'remotion';
import { Reviewable } from './Reviewable';
import { Persistent } from './Persistent';
import { Durable } from './Durable';
import { Visible } from './Visible';
import { Resumable } from './Resumable';
import { light, dark, type Scene } from './ui';

const scenes = {
  reviewable: Reviewable,
  persistent: Persistent,
  durable: Durable,
  visible: Visible,
  resumable: Resumable,
};
function Illustration({ Art, c }: { Art: React.FC<Scene>; c: Scene['c'] }) {
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [handle] = useState(() => delayRender('Hanken Grotesk'));
  useEffect(() => {
    document.fonts
      .load('500 16px Hanken')
      .then(() => continueRender(handle))
      .catch(cancelRender);
  }, [handle, continueRender, cancelRender]);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <svg
      width="100%"
      height="100%"
      viewBox="0 0 480 320"
      fontFamily="Hanken, sans-serif"
      fill={c.ink}
      textRendering="geometricPrecision"
    >
      <style>{`@font-face {font-family:Hanken;src:url("${staticFile(
        'Hanken.ttf'
      )}") format("truetype");font-weight:100 900;}`}</style>
      <rect width="480" height="320" fill={c.paper} />
      <Art t={frame / fps} c={c} />
    </svg>
  );
}
const palettes = { light, dark };
registerRoot(() => (
  <>
    {Object.entries(scenes).flatMap(([key, Art]) =>
      Object.entries(palettes).map(([theme, c]) => (
        <Composition
          id={key + '-' + theme}
          key={key + theme}
          component={() => <Illustration Art={Art} c={c} />}
          fps={60}
          durationInFrames={420}
          width={1440}
          height={960}
        />
      ))
    )}
  </>
));
