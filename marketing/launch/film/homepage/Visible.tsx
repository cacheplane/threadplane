import React from 'react';
import { ChevronDown, CloudSun, Droplets, Wind } from 'lucide-react';
import {
  Conversation,
  Label,
  Tick,
  during,
  gold,
  midnight,
  move,
  paint,
  type Scene,
} from './ui';

const T = { result: 2.22, close: 5.99 };

export function Visible({ t, c }: Scene) {
  const complete = during(t, T.result, 2.64, T.close, 6.41);
  // Let the skeleton dissolve directly into the corresponding weather rows.
  const weather = during(t, 2.39, 2.94, 6.03, 6.52);
  const placeholder = 1 - weather;
  const running = 1 - during(t, 2.18, 2.39, 6.22, 6.46);
  const sun = move(t, 2.45, 3.42);
  return (
    <>
      <Conversation c={c} prompt="Weather in San Francisco?" />
      <g transform="translate(28 86)">
        <rect width="424" height="62" rx="15" stroke={c.line} fill={c.fill} />
        <CloudSun x={18} y={19} size={24} color={c.ink} />
        <Label x={54} y={31} weight={610} size={17}>
          Get weather
        </Label>
        <g transform="translate(196 31)">
          <circle r={10} fill={paint(complete, c.dim, gold)} />
          <circle
            r={8}
            stroke={c.muted}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeDasharray="30 24"
            fill="none"
            opacity={running}
            transform={`rotate(${360 * t})`}
          />
          <Tick x={0} y={0} size={14} p={complete} stroke={midnight} />
        </g>
        <g opacity={running}>
          <Label x={216} y={31} size={15} fill={c.muted}>
            Running
          </Label>
          <rect
            x={340}
            y={14}
            width={68}
            height={34}
            rx={8}
            fill={c.paper}
            stroke={c.line}
          />
          <Label x={374} y={31} center size={15} weight={600}>
            Stop
          </Label>
        </g>
        <g opacity={during(t, 2.39, 2.61, T.close, 6.22)}>
          <Label x={216} y={31} size={15} fill={c.muted}>
            Complete
          </Label>
          <ChevronDown x={385} y={21} size={20} color={c.muted} />
        </g>
      </g>
      <g transform="translate(28 160)">
        <rect
          width={424}
          height={132}
          rx={16}
          fill={paint(complete, c.fill, c.sky)}
          stroke={paint(complete, c.line, c.skyLine)}
        />
        <g opacity={placeholder} fill={c.hint}>
          <rect x={20} y={23} width={118} height={10} rx={5} />
          <rect x={20} y={56} width={72} height={24} rx={8} />
          <rect x={105} y={67} width={54} height={11} rx={5.5} />
          <rect x={20} y={103} width={124} height={8} rx={4} />
          <rect x={174} y={103} width={106} height={8} rx={4} />
          <circle cx={356} cy={66} r={32} fill={c.dim} />
          <circle
            cx={356}
            cy={66}
            r={19}
            opacity={0.6 + 0.26 * Math.cos(t * 2 * Math.PI)}
          />
        </g>
        <g fill={c.skyInk} opacity={weather}>
          <Label x={20} y={28} size={17} weight={640}>
            San Francisco
          </Label>
          <Label x={20} y={69} size={36} weight={650}>
            68°F
          </Label>
          <Label x={111} y={73} size={18}>
            Sunny
          </Label>
          <Droplets x={20} y={98} size={17} color={c.skyInk} fill="none" />
          <Label x={44} y={107} size={15}>
            Humidity 55%
          </Label>
          <Wind x={174} y={98} size={17} color={c.skyInk} fill="none" />
          <Label x={198} y={107} size={15}>
            Wind 8 mph
          </Label>
        </g>
        <g
          opacity={weather}
          transform={`translate(356 66) scale(${0.74 + 0.26 * sun})`}
        >
          <circle r="29" fill={gold} />
          <g transform={`rotate(${-36 + 48 * sun + 16 * (t - 3)})`}>
            {Array.from({ length: 12 }, (_, i) => (
              <path
                key={i}
                d="M0-37v-7"
                transform={`rotate(${i * 30})`}
                stroke={gold}
                strokeWidth={4}
                strokeLinecap="round"
              />
            ))}
          </g>
        </g>
      </g>
    </>
  );
}
