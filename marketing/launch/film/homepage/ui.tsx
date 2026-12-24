import React from 'react';
import { Easing, interpolateColors } from 'remotion';
import { settle } from '../motion';

export type Scene = { t: number; c: typeof light };
export const light = {
  paper: '#ffffff',
  ink: '#15253e',
  muted: '#526277',
  line: '#dfe5ec',
  dim: '#edf1f6',
  hint: '#ccd5e1',
  fill: '#f6f8fb',
  warm: '#fff7e8',
  rim: '#eed29a',
  amber: '#86500a',
  action: '#15253e',
  actionText: '#ffffff',
  sky: '#e7f4ff',
  skyLine: '#c9e4fa',
  skyInk: '#173d62',
};
export const dark: typeof light = {
  paper: '#102038',
  ink: '#f4f7fb',
  muted: '#beccdd',
  line: '#334964',
  dim: '#203652',
  hint: '#496181',
  fill: '#192d47',
  warm: '#302c29',
  rim: '#74572b',
  amber: '#ffd178',
  action: '#ffb72a',
  actionText: '#102038',
  sky: '#163b5c',
  skyLine: '#2c5577',
  skyInk: '#e8f5ff',
};
export const gold = '#ffb214';
export const midnight = '#15253e';
export const paint = (p: number, a: string, b: string) =>
  interpolateColors(p, [0, 1], [a, b]);
const glide = Easing.bezier(0.42, 0, 0.25, 1);
export function move(t: number, a: number, b: number) {
  return t <= a ? 0 : t >= b ? 1 : glide((t - a) / (b - a));
}
export function during(t: number, a: number, b: number, c: number, d: number) {
  return move(t, a, b) - move(t, c, d);
}
export function Label({
  x,
  y,
  size = 16,
  weight = 530,
  fill,
  center = false,
  end = false,
  children,
}: {
  x: number;
  y: number;
  size?: number;
  weight?: number;
  fill?: string;
  center?: boolean;
  end?: boolean;
  children: React.ReactNode;
}) {
  return (
    <text
      x={x}
      y={y + size * 0.33}
      fontSize={size}
      fontWeight={weight}
      letterSpacing={size >= 20 ? -0.55 : -0.18}
      textAnchor={center ? 'middle' : end ? 'end' : 'start'}
      fill={fill}
    >
      {children}
    </text>
  );
}
export function Mark({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width="32" height="32" rx="10" fill={gold} />
      <path
        transform="translate(6 6) scale(.3125)"
        d="M4 34.5 58 6 40 58l-11.5-16.5L36 22 20 37.5z"
        fill={midnight}
      />
    </g>
  );
}
export function Conversation({ c, prompt }: { c: Scene['c']; prompt: string }) {
  return (
    <>
      <Mark x={28} y={28} />
      <rect x="72" y="34" width="96" height="7" rx="3.5" fill={c.hint} />
      <rect x="72" y="47" width="63" height="7" rx="3.5" fill={c.dim} />
      <rect x="222" y="26" width="230" height="36" rx="18" fill={c.dim} />
      <Label x={337} y={44} center size={15} weight={550}>
        {prompt}
      </Label>
    </>
  );
}
export function Tick({
  x,
  y,
  p = 1,
  stroke = midnight,
  size = 16,
}: {
  x: number;
  y: number;
  p?: number;
  stroke?: string;
  size?: number;
}) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${size / 16})`}
      d="M-6 0l4 4 8-8"
      fill="none"
      stroke={stroke}
      strokeWidth={2.15}
      strokeLinecap="round"
      strokeLinejoin="round"
      pathLength="1"
      strokeDasharray="1"
      strokeDashoffset={1 - p}
      opacity={p > 0 ? 1 : 0}
    />
  );
}
export function Pointer({
  t,
  x,
  y,
  press,
  fromX = 350,
}: {
  t: number;
  x: number;
  y: number;
  press: number;
  fromX?: number;
}) {
  // The pointer starts and ends outside the scene. A curved approach keeps
  // its tip clear of the secondary action. All coordinates stay fractional.
  const reach = move(t, press - 1.45, press - 0.15),
    release = move(t, press + 0.26, press + 1.24);
  const u = 1 - reach,
    v = release;
  if (u === 1 || v === 1) return null;
  const dx = x + (fromX - x) * u + 130 * v;
  const dy = y + (352 - y) * u + 22 * Math.sin(Math.PI * u) + (348 - y) * v;
  const scale = 1 - 0.16 * push(t, press);
  return (
    <g
      transform={`translate(${dx} ${dy}) rotate(${-6 + 8 * u}) scale(${scale})`}
    >
      <path
        transform="translate(0 2)"
        fill="#0b1c32"
        fillOpacity=".16"
        d="M0 0L26 17 16 18 21 29 14 32 9 21 0 28Z"
      />
      <path
        d="M0 1Q0 -1 2 .5L23 15Q25 17 22 17.5L14.7 18 19.5 27.5Q20 29 18 30L15.5 31Q14 31.6 13 30L8 20.7 2.1 26Q0 27.5 0 25Z"
        stroke="white"
        strokeWidth="1.85"
        strokeLinejoin="round"
        fill={midnight}
      />
    </g>
  );
}
export function push(t: number, press: number) {
  return move(t, press - 0.11, press) * (1 - settle(t, press, 0.063));
}
export function Button({
  t,
  c,
  press,
  x,
  y,
  width,
  label,
}: {
  t: number;
  c: Scene['c'];
  press: number;
  x: number;
  y: number;
  width: number;
  label: string;
}) {
  const down = push(t, press),
    hover = during(t, press - 0.35, press - 0.13, press + 0.23, press + 0.52);
  return (
    <g
      transform={`translate(${x + width / 2} ${y + 21}) scale(${
        1 - 0.045 * down
      })`}
    >
      <rect
        x={-width / 2}
        y={-21}
        width={width}
        height={42}
        rx={10}
        fill={c.action}
        stroke={gold}
        strokeWidth={hover * 6}
        strokeOpacity=".48"
        paintOrder="stroke"
      />
      <Label x={0} y={0} center weight={610} fill={c.actionText}>
        {label}
      </Label>
    </g>
  );
}
