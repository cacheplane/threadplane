import React from 'react';
import { Check, Database } from 'lucide-react';
import {
  Conversation,
  Label,
  Tick,
  during,
  gold,
  move,
  paint,
  type Scene,
} from './ui';

const steps = ['Find nonstop flights', 'Compare fares', 'Save the itinerary'];
export function Durable({ t, c }: Scene) {
  const done = steps.map((_, i) =>
    during(
      t,
      0.5 + 1.5 * i,
      1.07 + 1.5 * i,
      5.66 + (2 - i) * 0.24,
      6.18 + (2 - i) * 0.24
    )
  );
  const confirmed = during(t, 4.09, 4.38, 5.65, 5.88);
  const saving = 1 - during(t, 3.83, 4.09, 5.88, 6.12);
  return (
    <>
      <Conversation c={c} prompt="Plan my trip to New York" />
      <rect
        x={28}
        y={86}
        width={424}
        height={206}
        rx={18}
        fill={c.fill}
        stroke={c.line}
      />
      <path d="M62 124V206" stroke={c.hint} strokeWidth={2.5} />
      <path
        d={`M62 124v${41 * (done[0] + done[1])}`}
        stroke={gold}
        strokeWidth={2.5}
      />
      {steps.map((step, i) => {
        const p = done[i];
        const active = (i === 0 ? 1 : done[i - 1]) * (1 - p);
        return (
          <g key={step} transform={`translate(0 ${i * 41})`}>
            <circle
              cx={62}
              cy={124}
              r={12}
              fill={paint(p, c.paper, gold)}
              stroke={paint(p, c.hint, gold)}
              strokeWidth={1.5}
            />
            <circle cx={62} cy={124} r={4 * active} fill={gold} />
            <Tick x={62} y={124} p={move(p, 0.15, 1)} />
            <Label
              x={88}
              y={124}
              size={17}
              weight={590}
              fill={paint(active + p, c.muted, c.ink)}
            >
              {step}
            </Label>
            <g opacity={p} transform={`translate(${8 * (1 - p)} 0)`}>
              <Database x={355} y={116} size={16} color={c.muted} />
              <Label x={380} y={124} size={14} fill={c.muted}>
                Saved
              </Label>
            </g>
          </g>
        );
      })}
      <path d="M50 233H430" stroke={c.line} />
      <g opacity={saving}>
        <Label x={50} y={262} size={15} fill={c.muted}>
          Saving progress
        </Label>
        {[0, 1, 2].map((i) => (
          <circle
            key={i}
            cx={159 + i * 7}
            cy={263}
            r={1.65}
            fill={c.muted}
            opacity={0.5 + 0.45 * Math.cos(t * 2 * Math.PI - i * 1.4)}
          />
        ))}
      </g>
      <g opacity={confirmed}>
        <Check x={49} y={252} size={19} color={c.ink} />
        <Label x={76} y={262} size={15} weight={600}>
          All checkpoints saved
        </Label>
      </g>
      {done.map((p, i) => (
        <g key={i}>
          <rect
            x={302 + i * 44}
            y={258}
            width={40}
            height={7}
            rx={3.5}
            fill={c.line}
          />
          <rect
            x={302 + i * 44}
            y={258}
            width={40 * p}
            height={7}
            rx={3.5}
            fill={gold}
          />
        </g>
      ))}
    </>
  );
}
