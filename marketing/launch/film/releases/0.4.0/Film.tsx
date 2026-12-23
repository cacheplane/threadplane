import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { approach, settle, follow, logMix, GrowIris } from '../../motion';

import {
  MousePointer2,
  Check,
  ChevronDown,
  ChevronRight,
  ArrowUp,
  CodeXml,
} from 'lucide-react';

import { frames as T } from './release.json';
const ink = '#15253e',
  gold = '#ffaf00',
  paper = '#f4f6f9',
  sub = '#56677e',
  edge = '#dfe4eb';
const light =
  'inset 0 2px 1px #fff, 0 2px 4px #14274012,0 16px 32px -10px #0e244220,0 52px 85px -34px #0e244236';
const card = {
  background: 'white',
  borderRadius: 48,
  boxShadow: light,
  border: '2px solid #ffffff',
};
const row: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 28,
};
const abs = (x: number, y: number, transform = ''): React.CSSProperties => ({
  position: 'absolute',
  left: x,
  top: y,
  transform: 'translate(-50%,-50%) ' + transform,
});
const scale = (n: number) => 'scale(' + n + ')';
const word = (size: number, weight = 530): React.CSSProperties => ({
  fontSize: size,
  fontWeight: weight,
  lineHeight: 1.09,
  letterSpacing: '-0.042em',
  whiteSpace: 'nowrap',
});
const stage: React.CSSProperties = {
  background: paper,
  color: ink,
  fontFamily: 'Hanken, sans-serif',
  fontWeight: 500,
};
const F = useCurrentFrame;
const Plane = ({ size = 160 }: { size?: number }) => (
  <div
    style={{
      width: size,
      height: size,
      borderRadius: size * 0.235,
      background: 'linear-gradient(147deg,#ffdc69,#ffb000 50%,#f29400)',
      boxShadow:
        'inset 0 4px 5px #fff7ca99,inset 0 -5px 7px #b55d0033,0 5px 2px #cc7900,0 15px 22px -9px #4f2d0066,0 38px 65px -27px #8b4f0066',
      ...row,
    }}
  >
    <svg viewBox="0 0 64 64" width="75%">
      <path d="M4 34.5 58 6 40 58l-11.5-16.5L36 22 20 37.5z" fill="#111820" />
    </svg>
  </div>
);
const Badge = ({ age, size }: { age: number; size: number }) => {
  const air = Math.max(0, 1 - Math.pow(Math.max(0, age) / 7, 1.8)),
    bounce =
      Math.sin(Math.max(0, age - 7) * 1.1) *
      Math.exp(-Math.max(0, age - 7) * 0.45);
  const d =
    Array.from({ length: 360 }, (_, i) => {
      const t = (i * Math.PI) / 180,
        r = 113 + 3 * Math.cos(18 * t);
      return (
        (i ? 'L' : 'M') +
        (125 + Math.cos(t) * r) +
        ' ' +
        (125 + Math.sin(t) * r)
      );
    }).join('') + 'Z';
  return (
    <div
      style={{
        width: size,
        height: size,
        transform:
          'translateY(' +
          -100 * air +
          'px) rotate(' +
          (-12 + air * 27 - bounce * 3) +
          'deg) scale(' +
          (1 + air * 0.92 + bounce * 0.07) +
          ')',
        filter:
          'drop-shadow(0 ' +
          (6 + air * 24) +
          'px ' +
          (6 + air * 35) +
          'px #12233d38)',
      }}
    >
      <svg width="100%" viewBox="0 0 250 250">
        <path d={d} fill={gold} stroke="white" strokeWidth={8} />
        <text
          x="125"
          y="147"
          fontSize="69"
          fontWeight="870"
          textAnchor="middle"
          letterSpacing="-3"
          fill={ink}
        >
          FREE
        </text>
      </svg>
    </div>
  );
};
const Atom = ({ size }: { size: number }) => (
  <Img src={staticFile('react.svg')} width={size} height={size} />
);
const Wings = ({ f }: { f: number }) => {
  const open = settle(f, 45, 10),
    travel = settle(f, 82, 8);
  return (
    <div
      style={{
        ...abs(
          960,
          408,
          'perspective(1600px) rotateX(' +
            (12 - 10 * travel) +
            'deg) rotateZ(' +
            (-23 + 24 * open + f * 0.084) +
            'deg) ' +
            scale(1.1 - 0.24 * open + 0.04 * Math.sin(f / 31))
        ),
        width: 800,
        height: 700,
        filter: 'drop-shadow(0 29px 17px #13294420)',
      }}
    >
      <svg width="800" height="700" viewBox="0 0 800 700">
        <defs>
          <linearGradient id="steel" x1="0" y1="0" x2="0.69" y2="1">
            <stop stopColor="#506784" />
            <stop offset="0.22" stopColor="#15253e" />
            <stop offset=".53" stopColor="#091931" />
            <stop offset=".8" stopColor="#314866" />
            <stop offset="1" stopColor="#12243b" />
          </linearGradient>
        </defs>
        {[0, 60, 120].map((angle, i) => (
          <g
            key={i}
            transform={'rotate(' + angle * (0.15 + 0.85 * open) + ' 400 350)'}
          >
            {[0, 1, 2].map((j) => (
              <ellipse
                key={j}
                cx={400}
                cy={354 - j * 2}
                rx={348}
                ry={142}
                pathLength={1}
                strokeDasharray="1"
                strokeDashoffset={1 - settle(f, 39 + i * 4, 10)}
                fill="none"
                stroke={['#08172e', '#73869e', 'url(#steel)'][j]}
                strokeWidth={31 - j * 2}
                strokeLinecap="round"
              />
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
};
const Open = () => {
  const f = F(),
    p = settle(f, 39, 10),
    q = settle(f, 82, 6),
    s = settle(f, -10, 9);
  return (
    <AbsoluteFill style={stage}>
      <Wings f={f} />
      <div
        style={abs(
          960,
          408 + 112 * (1 - p),
          'perspective(1600px) rotateY(' +
            -32 * (1 - s) +
            'deg) rotate(' +
            (-12 * (1 - p) + f * 0.016) +
            'deg) ' +
            scale(
              (1 + 0.65 * (1 - s) + 0.025 * Math.sin(f / 15)) * (1 - 0.56 * p)
            )
        )}
      >
        <Plane size={310} />
      </div>
      <div
        style={{
          ...abs(1105 + 148 * p, 393 - 170 * p, scale(1 - 0.28 * p)),
          zIndex: 3,
        }}
      >
        <Badge size={176} age={f - T.hit + 7} />
      </div>
      <div
        style={{
          ...abs(960, 847 + 35 * (1 - p), scale(1.03 - f * 0.00035)),
          ...word(84, 550),
          overflow: 'hidden',
          height: 102,
          width: 1650,
          textAlign: 'center',
        }}
      >
        <div style={{ transform: 'translateY(' + -114 * q + 'px)' }}>
          Threadplane 0.4.0
        </div>
        <div
          style={{
            position: 'absolute',
            width: '100%',
            top: 0,
            transform: 'translateY(' + 114 * (1 - q) + 'px)',
          }}
        >
          Agent chat comes to React
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Cursor = ({
  x,
  y,
  press = 0,
}: {
  x: number;
  y: number;
  press?: number;
}) => (
  <div
    style={{
      position: 'absolute',
      left: x - 13,
      top: y - 13,
      filter: 'drop-shadow(0 5px 5px #13253a44)',
      transformOrigin: '13px 13px',
      transform: 'rotate(5deg) ' + scale(1 - press * 0.18),
    }}
  >
    <MousePointer2 size={90} stroke="white" fill={ink} strokeWidth={1.4} />
  </div>
);
const Linkage = ({ second = false }: { second?: boolean }) => {
  const f = F(),
    a = second ? T.ag : T.agent,
    t = f - a,
    p = settle(t, second ? 33 : 14, second ? 14 : 8),
    b = second ? settle(f, T.b4, 7) : 0;
  const l = second ? 820 : 515;
  return (
    <AbsoluteFill style={stage}>
      <div
        style={{
          ...abs(
            960 + (second ? 55 * (settle(t, 103, 9) - settle(t, 164, 10)) : 0),
            540,
            scale(
              logMix(approach(t, -6, 17), 1.11, 1) +
                0.027 * Math.cos(t / 27) +
                (second ? 0.056 * settle(t, 66, 18) : 0) +
                (second ? 0.105 * (settle(t, 103, 11) - settle(t, 164, 11)) : 0)
            )
          ),
          width: 1920,
          height: 1080,
        }}
      >
        <svg width={1920} height={1080}>
          {[0, 1].map((i) => (
            <g key={i} opacity={(i ? b : 1) * settle(t, second ? 55 : 29, 5)}>
              <path
                d={
                  'M' +
                  (second ? 720 : 635) +
                  ' ' +
                  (540 + (i ? 126 : -126) * b) +
                  ' C' +
                  (l + 140) +
                  ' ' +
                  (540 + (i ? 126 : -126) * b) +
                  ' 960 540 1110 540 H1400'
                }
                fill="none"
                stroke="#c6d1df"
                strokeWidth="6"
                pathLength="1"
                strokeDasharray="1"
                strokeDashoffset={1 - p}
              />
              <path
                d={
                  'M' +
                  (second ? 720 : 635) +
                  ' ' +
                  (540 + (i ? 126 : -126) * b) +
                  ' C' +
                  (l + 140) +
                  ' ' +
                  (540 + (i ? 126 : -126) * b) +
                  ' 960 540 1110 540 H1400'
                }
                fill="none"
                stroke={gold}
                strokeWidth="9"
                strokeLinecap="round"
                pathLength="1"
                strokeDasharray=".12 1"
                strokeDashoffset={
                  0.13 - 1.13 * settle(t, i ? 129 : second ? 55 : 31, 20)
                }
              />
            </g>
          ))}
        </svg>
        <div
          style={{
            ...abs(
              l / 2 + 122 + (second ? 438 : 580) * (1 - p),
              540 - 126 * b,
              scale(1 + 0.46 * (1 - p))
            ),
            ...row,
            ...word(76, 600),
          }}
        >
          <Img
            src={staticFile(second ? 'ag-ui.svg' : 'langchain.svg')}
            width={86}
          />
          {second ? 'AG-UI' : 'LangChain'}
        </div>
        {second && (
          <Img
            src={staticFile('b4-wordmark.svg')}
            width={330}
            style={{
              ...abs(l / 2 + 122, 756 - 90 * b, scale(0.4 + 0.6 * b)),
              opacity: b,
            }}
          />
        )}
        <div
          style={{
            ...abs(
              second ? 1090 : 960,
              540,
              'rotate(' + (1 - p) * -17 + 'deg) ' + scale(0.76 + 0.24 * p)
            ),
            opacity: settle(t, second ? 50 : 22, 6),
          }}
        >
          <Plane size={184} />
        </div>
        <div
          style={{
            ...abs(
              second ? 1440 : 1510,
              540,
              scale(0.65 + 0.35 * settle(t, second ? 69 : 39, 8))
            ),
            opacity: settle(t, second ? 69 : 39, 6),
            background: paper,
            padding: 20,
            ...row,
          }}
        >
          {second ? (
            <div
              style={{
                background: ink,
                color: 'white',
                ...word(49),
                borderRadius: '62px 62px 14px 62px',
                padding: '28px 44px',
              }}
            >
              React chat
            </div>
          ) : (
            <Atom size={175} />
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
};
const Code = () => {
  const f = F(),
    t = f - T.adapter,
    j = settle(f, T.jsx, 6),
    k = settle(f, T.jsx + 21, 5),
    r = settle(t, 11, 6);
  return (
    <AbsoluteFill style={stage}>
      <div
        style={{
          ...abs(
            960,
            540,
            'perspective(1800px) rotateY(' +
              -5 * (1 - r) +
              'deg) ' +
              scale(
                logMix(approach(t, -4, 14), 0.85, 1.025) +
                  0.015 * Math.sin(t / 19)
              )
          ),
          ...card,
          width: 1540,
          height: 690,
          padding: '72px 94px',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            ...row,
            justifyContent: 'start',
            borderBottom: '2px solid ' + edge,
            paddingBottom: 38,
            ...word(46, 550),
          }}
        >
          {j < 0.5 ? (
            <>
              <Img src={staticFile('langgraph.svg')} width={66} />
              LangGraph
            </>
          ) : (
            <>
              <Atom size={66} />
              React
            </>
          )}
        </div>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            clipPath: 'inset(186px 0 0 0)',
          }}
        >
          <div
            style={{
              ...abs(105, 399 - 148 * j),
              transform: 'translateY(-50%)',
              opacity: 1 - settle(f, T.jsx - 3, 2),
              ...word(57, 500),
              lineHeight: 1.66,
            }}
          >
            <div>
              const adapter = await import(
              <b style={{ fontWeight: 610, color: '#915000' }}>
                '@threadplane/langgraph'
              </b>
              );
            </div>
            <div style={{ opacity: r }}>
              return adapter.createSession({'({'}
            </div>
            <div style={{ paddingLeft: 74, opacity: r }}>
              ...context, apiUrl, assistantId: 'trip'
            </div>
            <div style={{ opacity: r }}>{'});'}</div>
          </div>
          <div
            style={{
              position: 'absolute',
              left: 116,
              top: 260 + 105 * (1 - j),
              opacity: settle(f, T.jsx + 1, 3),
              ...word(67, 520),
              lineHeight: 1.56,
            }}
          >
            <div>{'<AgentProvider createSession={createSession}>'}</div>
            <div
              style={{
                paddingLeft: 88,
                color: '#915000',
                opacity: k,
                transform: 'translateX(' + (1 - k) * 29 + 'px)',
              }}
            >
              {'<Chat />'}
            </div>
            <div>{'</AgentProvider>'}</div>
          </div>
        </div>
        <Cursor
          x={follow(
            t,
            [
              [0, 1390],
              [4, 1080],
              [30, 628],
              [55, 1170],
              [85, 438],
            ],
            6
          )}
          y={follow(
            t,
            [
              [0, 598],
              [4, 305],
              [30, 384],
              [55, 328],
              [85, 440],
            ],
            6
          )}
        />
      </div>
    </AbsoluteFill>
  );
};

const Chat = () => {
  const f = F(),
    t = f - T.chat,
    send = settle(f, T.send, 5),
    expand = settle(f, T.click, 5),
    tool = settle(f, T.tool, 5);
  const z =
    follow(
      t,
      [
        [0, 0.94],
        [7, 1.02],
        [26, 1.135],
        [49, 0.965],
        [70, 1.04],
        [124, 0.99],
        [149, 1.06],
        [183, 1],
      ],
      12
    ) +
    0.012 * Math.sin(t / 20);
  const reply = 'In June, 84.2% of flights arrived on time.';
  const n = Math.min(
    reply.length,
    Math.floor(Math.max(0, (f - T.stream) * 0.83))
  );
  const question = 'How often do flights arrive on time?';
  const press = (at: number) => Math.exp(-Math.pow((f - at) / 3, 2));
  return (
    <AbsoluteFill style={stage}>
      <div
        style={{
          ...abs(960 - 150 * (1 - send), 540 + 172 * (send - tool), scale(z)),
          width: 1500,
          height: 820,
        }}
      >
        <div
          style={{
            ...abs(950 + 64 * send, 405 - 294 * send),
            ...row,
            background: ink,
            color: 'white',
            ...word(46),
            padding: '30px 52px',
            borderRadius: 70 - 44 * send + 'px',
            boxShadow: light,
            width: 986 - 123 * send,
            justifyContent: 'space-between',
          }}
        >
          <span>
            {question.slice(
              0,
              Math.min(
                question.length,
                17 + Math.floor(Math.max(0, t - 10) * 0.63)
              )
            )}
          </span>
          <div
            style={{
              ...row,
              background: gold,
              borderRadius: 60,
              width: 72 * (1 - send),
              height: 72 - 17 * send,
              opacity: 1 - send,
              transform: scale(1 - 0.2 * press(T.send)),
            }}
          >
            <ArrowUp size={44} color={ink} />
          </div>
        </div>
        <div
          style={{
            position: 'absolute',
            top: 209,
            left: 36,
            width: 1428,
            height: (142 + 229 * expand) * tool,
            overflow: 'hidden',
            ...card,
            borderRadius: 36,
            opacity: tool,
          }}
        >
          <div
            style={{
              height: 133,
              ...row,
              justifyContent: 'flex-start',
              paddingLeft: 53,
              ...word(46),
            }}
          >
            <ChevronDown
              size={44}
              style={{ transform: 'rotate(' + (-90 + 90 * expand) + 'deg)' }}
            />
            Airline data activity
          </div>
          <div
            style={{
              position: 'absolute',
              left: 123,
              top: 130,
              width: 1208,
              height: 195,
              border: '2px solid ' + edge,
              borderRadius: 22,
              padding: '32px 38px',
            }}
          >
            <div style={{ ...row, ...word(44, 570), justifyContent: 'start' }}>
              <Check size={40} color="#146e4a" />
              Checking on-time trends{' '}
              <span style={{ color: sub, ...word(34) }}>Complete</span>
            </div>
            <div
              style={{
                ...row,
                justifyContent: 'start',
                gap: 8,
                color: sub,
                ...word(34),
                marginTop: 28,
              }}
            >
              <ChevronRight size={30} />
              Details
            </div>
          </div>
        </div>
        <div
          style={{
            position: 'absolute',
            top: 222 + tool * (170 + 228 * expand),
            left: 36,
            ...word(61, 470),
            background: 'white',
            boxShadow: light,
            borderRadius: 37,
            padding: '40px 54px',
            opacity: settle(f, T.stream - 5, 3),
          }}
        >
          {reply.slice(0, Math.min(9, n))}
          <strong>{reply.slice(9, Math.min(14, n))}</strong>
          {reply.slice(14, n)}
          {n < reply.length && (
            <span style={{ borderRight: '5px solid ' + gold }} />
          )}
        </div>
        <div
          style={{
            opacity:
              settle(t, 16, 4) -
              settle(t, 51, 4) +
              settle(t, 129, 4) -
              settle(t, 205, 5),
          }}
        >
          <Cursor
            x={follow(
              t,
              [
                [0, 1430],
                [22, 1351],
                [96, 635],
                [134, 126],
                [178, 833],
              ],
              7
            )}
            y={follow(
              t,
              [
                [0, 740],
                [22, 407],
                [96, 455],
                [134, 274],
                [178, 415],
              ],
              7
            )}
            press={press(T.click) + press(T.send)}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Chart = () => {
  const f = F(),
    t = f - T.chart,
    g = settle(t, -5, 8),
    end = settle(t, 78, 6);
  const a = Math.min(1, Math.max(0, (f - T.draw + 12) / 67)),
    amount = a * a * (3 - 2 * a);
  const samples = [76, 79, 77, 82, 80, 84.2],
    points = samples.map((v, i) => [153 + i * 218, 533 - (v - 76) * 47]);
  const path = 'M' + points.map((p) => p.join(' ')).join(' L');
  return (
    <AbsoluteFill style={stage}>
      <div
        style={{
          ...abs(
            960,
            541 - 20 * end,
            'perspective(1800px) rotateX(' +
              (1 - g) * 12 +
              'deg) ' +
              scale(
                logMix(g, 0.84, 1.07) - 0.11 * end + 0.016 * Math.sin(t / 23)
              )
          ),
          width: 1410,
          height: 752,
          ...card,
        }}
      >
        <div
          style={{ position: 'absolute', left: 64, top: 49, ...word(45, 560) }}
        >
          On-time arrivals (%)
        </div>
        <svg
          width={1410}
          height={752}
          style={{ fontSize: 37, letterSpacing: '-0.03em', color: sub }}
        >
          <defs>
            <linearGradient id="under" x2="0" y2="1">
              <stop stopColor="#182e4d" stopOpacity=".25" />
              <stop offset="1" stopColor="#182e4d" stopOpacity=".01" />
            </linearGradient>
            <clipPath id="crop">
              <rect
                x={140}
                y={95}
                width={13 + 1090 * amount + 10 * end}
                height={488}
              />
            </clipPath>
          </defs>
          {[76, 80, 84].map((v, i) => (
            <g key={v}>
              <text x={83} y={545 - i * 188} fill={sub}>
                {v}
              </text>
              <path
                d={'M153 ' + (533 - i * 188) + 'h1090'}
                stroke={edge}
                strokeWidth={2}
              />
            </g>
          ))}
          {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'].map((m, i) => (
            <text
              key={m}
              x={153 + i * 218}
              y={605}
              fill={sub}
              textAnchor="middle"
            >
              {m}
            </text>
          ))}
          <g clipPath="url(#crop)">
            <path d={path + ' V533 H153Z'} fill="url(#under)" />
            <path
              d={path}
              stroke={ink}
              strokeWidth={7}
              fill="none"
              strokeLinejoin="round"
            />
          </g>
          {points.map(([x, y], i) => (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={11 * settle(t, [9, 32, 41, 50, 60, 76][i], 3)}
              fill="white"
              stroke={ink}
              strokeWidth={6}
            />
          ))}
          <circle
            cx={1243}
            cy={148}
            r={19 * end}
            fill={gold}
            stroke={ink}
            strokeWidth={4}
          />
        </svg>
        <div
          style={{
            ...abs(1111, 136, scale(0.68 + 0.32 * end)),
            opacity: end,
            ...word(44, 560),
            background: ink,
            padding: '17px 28px',
            color: 'white',
            borderRadius: 24,
          }}
        >
          84.2%
        </div>
        <div
          style={{
            position: 'absolute',
            left: 68,
            bottom: 46,
            ...row,
            ...word(34),
            gap: 12,
          }}
        >
          <ChevronRight size={33} />
          View chart data
        </div>
        <div
          style={{
            position: 'absolute',
            right: 68,
            bottom: 46,
            ...word(34),
            color: sub,
          }}
        >
          Vercel json-render
        </div>
      </div>
    </AbsoluteFill>
  );
};

// 3× captures of the same React session. Keep the pointer in capture
// coordinates so the push toward each control preserves contact.
const Booking = () => {
  const f = F();
  const t = f - T.foundation;
  const open = approach(f, T.approve, 4);
  const push = settle(f, T.zoom, 16);
  const enter = approach(t, 0, 12);
  const formScale = logMix(enter, 0.82, 0.91) + 0.055 * settle(t, 35, 26);
  const dialogScale = logMix(open, 0.68, 1.05) + 0.15 * push;
  const press = (at: number) => Math.exp(-Math.pow((f - at) / 3, 2));
  const x = follow(
    f,
    [
      [T.foundation, 1030],
      [T.foundation + 12, 147],
      [T.nonstop + 9, 858],
    ],
    6
  );
  const y = follow(
    f,
    [
      [T.foundation, 390],
      [T.foundation + 12, 520],
      [T.nonstop + 12, 682],
    ],
    5
  );
  const aim = settle(f, T.approve + 12, 11);
  const formX = 960 + (x - 660) * formScale;
  const formY = 543 + (y - 405) * formScale;
  return (
    <AbsoluteFill style={stage}>
      <div
        style={{
          ...abs(960, 105 + 20 * (1 - enter) + 255 * open),
          ...word(54),
          color: ink,
          opacity: approach(t, 8, 3),
        }}
      >
        A2UI Foundation preview
      </div>
      <div
        style={{
          ...abs(
            960,
            543 - 20 * open,
            scale(formScale * (1 - 0.46 * open - 0.012 * press(T.review)))
          ),
          width: 1320,
          height: 810,
          borderRadius: 48,
          boxShadow: light,
          overflow: 'hidden',
        }}
      >
        <Img src={staticFile('flight.png')} width={1320} />
        <Img
          src={staticFile('nonstop.png')}
          width={1320}
          style={{
            position: 'absolute',
            inset: 0,
            opacity: f >= T.nonstop ? 1 : 0,
          }}
        />
      </div>
      {f > T.approve && (
        <>
          <AbsoluteFill
            style={{ background: '#15253e', opacity: open * 0.32 }}
          />
          <div
            style={{
              ...abs(960, 523 + 184 * (1 - open), scale(dialogScale)),
              width: 1320,
              height: 498,
              borderRadius: 48,
              overflow: 'hidden',
              boxShadow: '0 36px 94px -16px #0e1e3470',
            }}
          >
            <Img src={staticFile('approve.png')} width={1320} />
          </div>
        </>
      )}
      <div style={{ opacity: approach(t, 9, 3) }}>
        <Cursor
          x={formX + aim * (960 - 380 * dialogScale - formX)}
          y={formY + aim * (523 + 182 * dialogScale - formY)}
          press={press(T.nonstop) + press(T.review)}
        />
      </div>
    </AbsoluteFill>
  );
};

const Close = () => {
  const f = F(),
    t = f - T.free,
    c = settle(f, T.cloud - 6, 8),
    p = settle(f, T.url, 7),
    e = settle(f, T.lockup - 10, 8);
  const x = 960 - 536 * c + 85 * p,
    y = 385 + 155 * c;
  return (
    <AbsoluteFill style={stage}>
      <div
        style={{
          ...abs(
            960,
            540,
            scale(1.034 + 0.026 * Math.sin(t / 29) + 0.104 * settle(t, 103, 19))
          ),
          width: 1920,
          height: 1080,
        }}
      >
        <div
          style={{
            ...abs(x, y, 'rotateY(' + p * 180 + 'deg) ' + scale(1 - 0.22 * c)),
            backfaceVisibility: 'hidden',
          }}
        >
          <Badge age={t} size={346} />
        </div>
        <div
          style={{
            ...abs(x, y, 'rotateY(' + (-180 + p * 180) + 'deg)'),
            backfaceVisibility: 'hidden',
          }}
        >
          <Plane size={156} />
        </div>
        <div
          style={{
            ...abs(960 + 150 * c - 35 * p, 690 - 150 * c),
            ...word(86),
            height: 110,
            width: 1280,
            overflow: 'hidden',
            textAlign: 'center',
          }}
        >
          {['No extra runtime', 'No cloud subscription'].map((line, i) => (
            <div
              key={line}
              style={{
                position: 'absolute',
                width: '100%',
                transform:
                  'translateY(' +
                  (123 * (i - c) - 131 * settle(f, T.url + 7, 4)) +
                  'px)',
              }}
            >
              {line}
            </div>
          ))}
        </div>
        <div
          style={{
            ...abs(1070, 540),
            ...word(113, 610),
            clipPath:
              'inset(0 ' + (100 - 100 * settle(f, T.url + 12, 6)) + '% 0 0)',
          }}
        >
          Threadplane<span style={{ opacity: e }}>.ai</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const Film = () => {
  const f = F();
  return (
    <AbsoluteFill style={stage}>
      <style>
        {'@font-face{font-family:Hanken;src:url("' +
          staticFile('Hanken.ttf') +
          '") format("truetype");font-weight:100 900}'}
      </style>
      {f < T.agent ? (
        <Open />
      ) : f < T.adapter ? (
        <Linkage />
      ) : f < T.chat + 13 ? (
        <GrowIris
          from={<Code />}
          to={<Chat />}
          at={T.chat}
          x={495}
          y={605}
          dur={13}
          inner={0.89}
          r0={18}
        />
      ) : f < T.chart ? (
        <Chat />
      ) : f < T.foundation + 12 ? (
        <GrowIris
          from={<Chart />}
          to={<Booking />}
          at={T.foundation}
          x={1450}
          y={275}
          dur={12}
          inner={0.94}
          r0={18}
        />
      ) : f < T.ag ? (
        <Booking />
      ) : f < T.free ? (
        <Linkage second />
      ) : (
        <Close />
      )}
    </AbsoluteFill>
  );
};
