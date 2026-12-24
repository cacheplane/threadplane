// Circular transition adapted from Cinetic GrowIris (see CINETIC-LICENSE).
import React from 'react';
import {
  AbsoluteFill,
  Easing,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

const ease = Easing.bezier(0.16, 1, 0.3, 1);
type IrisProps = {
  from: React.ReactNode;
  to: React.ReactNode;
  at: number;
  x: number;
  y: number;
  dur: number;
  inner: number;
  r0: number;
};
export function GrowIris({ from, to, at, x, y, dur, inner, r0 }: IrisProps) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  if (frame < at) return <AbsoluteFill>{from}</AbsoluteFill>;
  if (frame >= at + dur) return <AbsoluteFill>{to}</AbsoluteFill>;
  const t = (frame - at + 1) / dur;
  const radius =
    Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) + 8;
  const r = r0 + (radius - r0) * (1 - Math.pow(1 - t, 1.35));
  const maskImage = `radial-gradient(ellipse ${r}px ${r}px at ${x}px ${y}px, #000 ${Math.max(
    0,
    100 - 600 / r
  )}%, transparent 100%)`;
  return (
    <AbsoluteFill>
      <AbsoluteFill>{from}</AbsoluteFill>
      <AbsoluteFill style={{ maskImage }}>
        <AbsoluteFill
          style={{
            transformOrigin: `${x}px ${y}px`,
            transform: `scale(${inner + (1 - inner) * ease(t)})`,
          }}
        >
          {to}
        </AbsoluteFill>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
