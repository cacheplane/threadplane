import React from 'react';
import { Pause, Plane } from 'lucide-react';
import {
  Button,
  Conversation,
  Label,
  Pointer,
  Tick,
  during,
  gold,
  midnight,
  move,
  paint,
  type Scene,
} from './ui';

const T = {
  press: 2.35,
  approve: 2.52,
  depart: 3.38,
  arrive: 5.38,
  reset: 5.96,
};

// A single panel changes height around its centre. Title and action rows
// clear before the receipt appears, so no moving text crosses another row.
export function Reviewable({ t, c }: Scene) {
  const fold = during(t, T.approve, 3.36, T.reset, 6.87);
  const ask = 1 - during(t, 2.64, 2.85, 6.35, 6.64);
  const receipt = during(t, 2.85, 3.15, 6.1, 6.35);
  const pending = 1 - during(t, 2.48, 2.63, 6.28, 6.48);
  const approved = during(t, 2.63, 2.88, 6.08, 6.28);
  const actions = 1 - during(t, 2.44, 2.69, 6.6, 6.94);
  const flight = move(t, T.depart, T.arrive) * fold;
  const plane = 30 + flight * 188;
  const panel = paint(fold, c.warm, c.fill);
  return (
    <>
      <Conversation c={c} prompt="Find a nonstop flight to NYC" />
      <g transform={`translate(28 ${86 + fold * 28})`}>
        <rect
          width="424"
          height={206 - fold * 56}
          rx="18"
          stroke={paint(fold, c.rim, c.line)}
          fill={panel}
        />
        <circle cx="34" cy="34" r="12" fill={gold} />
        <g opacity={pending}>
          <Pause x={27} y={27} size={14} stroke={midnight} fill={midnight} />
          <Label x={56} y={34} size={16} weight={620} fill={c.amber}>
            Waiting for your approval
          </Label>
        </g>
        <g opacity={ask}>
          <Label x={22} y={76} size={24} weight={650}>
            Book flight UA123 for $420?
          </Label>
        </g>
        <g opacity={actions}>
          <circle cx="235" cy="111" r="1.6" fill={c.muted} />
          <Label x={250} y={111} size={16} fill={c.muted}>
            8:00 AM
          </Label>
          <circle cx="328" cy="111" r="1.6" fill={c.muted} />
          <Label x={402} y={111} end size={16} fill={c.muted}>
            Nonstop
          </Label>
          <Button
            c={c}
            t={t}
            press={T.press}
            x={22}
            y={142}
            width={132}
            label="Book flight"
          />
          <rect
            x="166"
            y="142"
            width="96"
            height="42"
            rx="10"
            stroke={c.line}
            fill={c.paper}
          />
          <Label x={214} y={163} center weight={600}>
            Cancel
          </Label>
        </g>
        <g opacity={approved}>
          <Tick x={34} y={34} p={move(t, 2.62, 2.94)} />
          <Label x={56} y={34} weight={620}>
            Booking approved
          </Label>
        </g>
        <g opacity={receipt}>
          <Label x={22} y={76} size={24} weight={650}>
            Flight UA123
          </Label>
          <Label x={402} y={76} size={24} weight={650} end>
            $420
          </Label>
        </g>
        <g transform={`translate(0 ${4 * fold - 4})`}>
          <Label x={22} y={115} fill={c.muted}>
            Los Angeles
          </Label>
          <g transform={`translate(${184 * fold} 0)`}>
            <Label x={150} y={115} fill={c.muted}>
              New York
            </Label>
          </g>
          <path
            d={`M126 115h${192 * fold}`}
            stroke={c.hint}
            strokeWidth="2"
            strokeDasharray="2 5"
            strokeLinecap="round"
          />
          <path
            d={`M126 115h${flight * 188}`}
            stroke={gold}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <g transform={`translate(${100 + plane - 4 * fold} 115) rotate(45)`}>
            <circle r={13} fill={panel} />
            <Plane x={-9} y={-9} size={18} fill={c.ink} color={c.ink} />
          </g>
        </g>
      </g>
      <Pointer t={t} x={159} y={256} press={T.press} />
    </>
  );
}
