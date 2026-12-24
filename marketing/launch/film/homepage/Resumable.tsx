import React from 'react';
import { ArrowRight, Pause, Play } from 'lucide-react';
import {
  Button,
  Conversation,
  Label,
  Pointer,
  Tick,
  during,
  gold,
  midnight,
  type Scene,
} from './ui';

const T = { press: 1.84, restart: 2.22, ready: 4.72, reset: 6.02 };
const stages = ['Flight', 'Hotel', 'Itinerary'];
export function Resumable({ t, c }: Scene) {
  const paused = 1 - during(t, T.press, 2.11, 6.52, 6.91);
  const working = during(t, 2.11, 2.35, 4.48, T.ready);
  const ready = during(t, T.ready, 5.05, T.reset, 6.32);
  const progress = during(t, T.restart, T.ready, T.reset, 6.59);
  return (
    <>
      <Conversation c={c} prompt="Build my New York itinerary" />
      <rect
        x={28}
        y={86}
        width={424}
        height={206}
        rx={18}
        fill={c.fill}
        stroke={c.line}
      />
      <g transform="translate(50 108)">
        <text fontWeight={635} fontSize={21} letterSpacing={-0.48} y={18}>
          New York trip
        </text>
        <g opacity={paused} fill={c.amber}>
          <Pause x={304} y={3} size={16} color={c.amber} fill={c.amber} />
          <Label x={380} y={11} size={16} end weight={610}>
            Paused
          </Label>
        </g>
        <g opacity={working}>
          <Play x={296} y={3} size={16} color={c.muted} fill={c.muted} />
          <Label x={380} y={11} end fill={c.muted}>
            Running
          </Label>
        </g>
        <g opacity={ready}>
          <Tick x={320} y={11} stroke={c.ink} />
          <Label x={380} y={11} end>
            Ready
          </Label>
        </g>
        <path d="M22 63H348" stroke={c.line} strokeWidth={4} />
        <path
          d={`M22 63H${185 + 163 * progress}`}
          stroke={gold}
          strokeWidth={4}
        />
        <circle
          cx={185 + 163 * progress}
          cy="63"
          r="6"
          fill={c.ink}
          stroke={c.paper}
          strokeWidth="2"
          opacity={working}
        />
        {stages.map((stage, i) => {
          const x = 22 + i * 163;
          const p = i < 2 ? 1 : during(t, 4.29, 4.84, T.reset, 6.32);
          return (
            <g key={stage}>
              <circle
                cx={x}
                cy={63}
                r={13}
                fill={c.paper}
                stroke={c.hint}
                strokeWidth={1.6}
              />
              <circle cx={x} cy={63} r={14 * p} fill={gold} />
              <Tick x={x} y={63} p={p} stroke={midnight} />
              <Label x={x} y={96} size={15} center fill={c.muted}>
                {stage}
              </Label>
            </g>
          );
        })}
        <g opacity={working}>
          <Label x={0} y={141} fill={c.muted}>
            Building your itinerary…
          </Label>
        </g>
        <g opacity={paused}>
          <Button
            x={0}
            y={120}
            width={162}
            t={t}
            c={c}
            press={T.press}
            label="Continue thread"
          />
          <Label x={380} y={141} end size={15} fill={c.muted}>
            2 of 3 complete
          </Label>
        </g>
        <g opacity={ready}>
          <Label x={0} y={141} weight={615}>
            View itinerary
          </Label>
          <ArrowRight x={112} y={132} size={18} color={c.ink} />
          <Label x={380} y={141} end size={15} fill={c.muted}>
            3 of 3 complete
          </Label>
        </g>
      </g>
      <Pointer t={t} x={192} y={254} press={T.press} />
    </>
  );
}
