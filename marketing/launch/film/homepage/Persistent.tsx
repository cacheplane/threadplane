import React from 'react';
import { MessageSquare, MessagesSquare, Plane, History } from 'lucide-react';
import { Mark, Label, Pointer, gold, midnight, during, type Scene } from './ui';

const T = { select: 1.74, return: 5.25 };
const trips = [
  {
    name: 'Lisbon trip',
    date: 'Today',
    from: 'Boston',
    to: 'Lisbon',
    number: 'TP 218',
  },
  {
    name: 'New York trip',
    date: 'Yesterday',
    from: 'Los Angeles',
    to: 'New York',
    number: 'UA123',
  },
];

export function Persistent({ t, c }: Scene) {
  const selected = during(t, T.select, 2.16, T.return, 5.67);
  const first = 1 - during(t, T.select, 1.99, 5.52, 5.9);
  const second = during(t, 2, 2.38, T.return, 5.5);
  return (
    <>
      <path d="M0 0H175V320H0Z" fill={c.fill} />
      <path d="M175 0V320" stroke={c.line} />
      <MessagesSquare x={25} y={32} size={21} color={c.muted} />
      <Label x={56} y={42} weight={650} size={18}>
        Threads
      </Label>
      <rect
        x="12"
        y={76 + selected * 72}
        width="151"
        height="62"
        rx="12"
        stroke={c.rim}
        fill={c.warm}
      />
      {trips.map((trip, i) => (
        <g key={trip.number} transform={`translate(0 ${i * 72})`}>
          <MessageSquare x={24} y={90} size={16} color={c.muted} />
          <Label x={48} y={98} weight={625} size={15.5}>
            {trip.name}
          </Label>
          <Label x={48} y={118} size={13.5} fill={c.muted}>
            {trip.date}
          </Label>
        </g>
      ))}
      <g fill={c.hint}>
        <MessageSquare x={24} y={234} size={16} color={c.hint} fill="none" />
        <rect x={48} y={238} width={82} height={7} rx={3.5} />
        <rect x={48} y={256} width={55} height={6} rx={3} />
      </g>
      <rect x={263} y={30} width={189} height={34} rx={17} fill={c.dim} />
      <rect x={282} y={44} width={151} height={6} rx={3} fill={c.hint} />
      <Mark x={201} y={84} />
      <rect x={245} y={89} width={105} height={7} rx={3.5} fill={c.hint} />
      <rect x={245} y={103} width={70} height={7} rx={3.5} fill={c.dim} />
      <rect
        x={201}
        y={134}
        width={251}
        height={110}
        rx={15}
        fill={c.fill}
        stroke={c.line}
      />
      <circle cx={234} cy={168} r={16} fill={gold} />
      <Plane x={225} y={159} size={18} fill={midnight} color={midnight} />
      {trips.map((trip, i) => {
        const p = i === 0 ? first : second;
        return (
          <g
            key={trip.number}
            opacity={p}
            transform={`translate(0 ${6 * (1 - p)})`}
          >
            <Label x={261} y={168} size={19} weight={650}>
              {'Flight ' + trip.number}
            </Label>
            <Label x={218} y={211} size={16} fill={c.muted}>
              {trip.from + '  →  ' + trip.to}
            </Label>
          </g>
        );
      })}
      <g opacity={0.56 + 0.44 * (first + second)}>
        <History x={203} y={265} size={17} color={c.muted} />
        <Label x={227} y={274} size={15} fill={c.muted}>
          Saved conversation
        </Label>
      </g>
      <Pointer t={t} x={129} y={188} fromX={212} press={T.select} />
      <Pointer t={t} x={123} y={120} fromX={204} press={T.return} />
    </>
  );
}
