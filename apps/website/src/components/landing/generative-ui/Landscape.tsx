'use client';

import Link from 'next/link';
import { useState, type CSSProperties } from 'react';
import {
  AppWindow,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Blocks,
  Braces,
  Code2,
  MessageSquareText,
  PanelsTopLeft,
} from 'lucide-react';
import { useDocsFramework } from '../../../lib/use-docs-framework';
import { libraryMarks } from './marks';

const branches = [
  {
    Icon: Blocks,
    title: 'App components',
    payload: 'Tool result',
    links: [
      {
        name: 'Threadplane Tool Views',
        href: '/ag-ui/guides/tool-views',
        logo: libraryMarks['answer-ui'],
      },
    ],
  },
  {
    Icon: PanelsTopLeft,
    title: 'UI descriptions',
    payload: 'Component tree',
    links: [
      { name: 'Google A2UI', href: '#a2ui', logo: libraryMarks.a2ui },
      {
        name: 'Vercel json-render',
        href: '#render',
        logo: libraryMarks.render,
      },
      { name: 'OpenUI Lang', href: 'https://www.openui.com/docs/openui-lang' },
    ],
  },
  {
    Icon: Braces,
    title: 'Inline programs',
    payload: 'JSX in Markdown',
    links: [
      {
        name: 'Intelligent Answer UI',
        href: '#answer-ui',
        logo: libraryMarks['answer-ui'],
      },
    ],
  },
  {
    Icon: AppWindow,
    title: 'Embedded apps',
    payload: 'Widget resource',
    links: [
      {
        name: 'MCP Apps',
        href: 'https://modelcontextprotocol.io/extensions/apps/overview',
      },
      {
        name: 'ChatGPT',
        href: 'https://developers.openai.com/plugins/build/chatgpt-ui',
      },
    ],
  },
  {
    Icon: Code2,
    title: 'Generated apps',
    payload: 'Source code',
    links: [
      {
        name: 'Claude Artifacts',
        href: 'https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them',
      },
    ],
  },
];

// Each destination owns one row. Connect to the midpoint of each group so
// lines stay aligned when labels wrap or more destinations are added.
const rows = branches.map((b) => b.links.length);
function Fan({ counts, active }: { counts: number[]; active?: number }) {
  const height = counts.reduce((sum, count) => sum + count, 0) * 100;
  const center = height / 2;
  const fork = active !== undefined;
  return (
    <svg
      className={fork ? 'fork' : 'reach'}
      viewBox={`0 0 100 ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {counts.map((count, i) => {
        const y =
          100 * counts.slice(0, i).reduce((sum, n) => sum + n, 0) + 50 * count;
        return (
          <path
            key={i}
            className={i === active ? 'lit' : undefined}
            d={`M0 ${center} C46 ${center} 38 ${y} 100 ${y}`}
          />
        );
      })}
    </svg>
  );
}

export function Landscape() {
  const [hot, setHot] = useState(-1);
  const framework = useDocsFramework();
  return (
    <div className="landscape" id="landscape">
      <h2 id="landscape-title">The generative UI landscape.</h2>
      <div
        className="mapboard"
        onPointerLeave={() => setHot(-1)}
        onBlur={() => setHot(-1)}
      >
        <div className="origin">
          <MessageSquareText aria-hidden="true" />
          Agent
        </div>
        <Fan counts={rows} active={hot} />
        <div
          className="branches"
          style={
            { '--rows': rows.reduce((sum, n) => sum + n, 0) } as CSSProperties
          }
        >
          {branches.map(({ Icon, links, title, payload }, i) => (
            <div
              key={title}
              style={{ '--qty': links.length } as CSSProperties}
              className={'branch' + (hot === i ? ' lit' : '')}
              onPointerEnter={() => setHot(i)}
              onFocus={() => setHot(i)}
            >
              <div className="kind">
                <Icon aria-hidden="true" />
              </div>
              <div className="desc">
                <h3>{title}</h3>
                <p>{payload}</p>
              </div>
              <Fan counts={links.map(() => 1)} />
              <div className="exits">
                {links.map((link) => {
                  const { name, href } = link;
                  const external = href.startsWith('https:');
                  const Arrow = external
                    ? ArrowUpRight
                    : href.startsWith('#')
                    ? ArrowDown
                    : ArrowRight;
                  return (
                    <Link
                      key={name}
                      className={external ? undefined : 'local'}
                      prefetch={false}
                      href={
                        href.startsWith('/')
                          ? '/docs/' + framework + href
                          : href
                      }
                      target={external ? '_blank' : undefined}
                      rel={external ? 'noopener noreferrer' : undefined}
                    >
                      {'logo' in link && link.logo && (
                        <img src={link.logo} width={20} height={20} alt="" />
                      )}
                      {name}
                      <Arrow aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
