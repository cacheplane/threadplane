import {
  useState,
  useEffect,
  useRef,
  type ReactNode,
  type ComponentType,
} from 'react';
import { Check, Copy } from 'lucide-react';
import { registerPreview } from '../galleries/landing';
import { format } from '../galleries/product';
import { AngularMark, ReactMark } from '../src/components/ui/FrameworkMarks';
import type { Example, Framework } from './types';

function pretty(text: string) {
  return text
    .split(
      /("(?:\\.|[^"\\])*"|'[^']*'|\b(?:import|from|type|class|export|readonly|useEffect|if|null|true|false|return|function|const|Math|useState|Number)\b|<\/?[\w-]+|\b\d+(?:\.\d+)?\b|\x60\x60\x60(?:answer-ui-v1)?)/g
    )
    .map((v, i, all) => {
      if (i % 2 === 0) return v;
      const kind = /^["']/.test(v)
        ? all[i + 1]?.startsWith(':')
          ? 'key'
          : 'val'
        : v.startsWith('<')
        ? 'tag'
        : /^\d/.test(v)
        ? 'num'
        : v.startsWith('\x60')
        ? 'fence'
        : 'keyword';
      return (
        <span className={kind} key={i}>
          {v}
        </span>
      );
    });
}

const fence = '\x60\x60\x60';
export function MarkdownSource({ text }: { text: string }) {
  const start = text.indexOf(fence);
  const end = text.lastIndexOf(fence);
  const prose = (value: string) =>
    value.split(/(\*\*[^*]+\*\*)/g).map((piece, i) =>
      i % 2 === 0 ? (
        piece
      ) : (
        <span key={i} className="accent">
          {piece}
        </span>
      )
    );
  return (
    <>
      <span className="prose-code">{prose(text.slice(0, start))}</span>
      {pretty(text.slice(start, end + fence.length))}
      <span className="prose-code">
        {prose(text.slice(end + fence.length))}
      </span>
    </>
  );
}

export function Turn({
  question,
  reply,
  after,
  children,
}: {
  question: string;
  reply: ReactNode;
  after?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="exchange" role="group" aria-label="Example conversation">
      <div className="question">
        <span className="who">You </span>
        {question}
      </div>
      <div className="answer-turn">
        <div className="speaker">
          <img
            src="/brand/logo-180.png"
            width="26"
            height="26"
            alt="Assistant"
          />
          {typeof reply === 'string' ? <p>{reply}</p> : reply}
        </div>
        {children}
        {after}
      </div>
    </div>
  );
}

function Source({
  sources,
  signal,
}: {
  sources: Record<string, unknown>;
  signal: string;
}) {
  const names = Object.keys(sources);
  const [tab, select] = useState(names[0]);
  const active = names.includes(tab) ? tab : names[0];
  const value = sources[active];
  const text = typeof value === 'string' ? value : format(value);
  const pre = useRef<HTMLPreElement>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 1800);
    return () => clearTimeout(timer);
  }, [notice]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setNotice('Copied');
    } catch {
      if (pre.current) window.getSelection()?.selectAllChildren(pre.current);
      setNotice('Select code to copy');
    }
  }
  return (
    <div className="source" data-format={active}>
      <div className="codebar">
        <div className="sources" role="group" aria-label="Source">
          {names.map((name) => (
            <button
              key={name}
              aria-pressed={active === name}
              onClick={() => {
                select(name);
                setNotice('');
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <button
          className="clip"
          aria-label={'Copy ' + active}
          title="Copy code"
          onClick={copy}
        >
          {notice && <span role="status">{notice}</span>}
          {notice === 'Copied' ? <Check /> : <Copy />}
        </button>
      </div>
      <pre ref={pre}>
        <code>
          {active === 'Markdown' ? (
            <MarkdownSource text={text} />
          ) : (
            pretty(text)
          )}
        </code>
      </pre>
      {signal && (
        <output className="signal">
          <i />
          {signal}
        </output>
      )}
    </div>
  );
}

function Pair({
  example,
  framework,
}: {
  example: Example;
  framework: Framework;
}) {
  const [signal, report] = useState(example.initialSignal ?? '');
  const { reply, after, question, View, style } = example;
  return (
    <div className="pair">
      <Source sources={example.sources(framework)} signal={signal} />
      <div className="panel">
        <div className="hold">
          <Turn
            question={question}
            reply={typeof reply === 'function' ? reply(signal) : reply}
            after={after}
          >
            <div className="demo" style={style?.(signal)}>
              <View report={report} />
            </div>
          </Turn>
        </div>
      </div>
    </div>
  );
}

function Examples({
  examples,
  host,
}: {
  examples: Example[];
  host: HTMLElement;
}) {
  const [selected, choose] = useState(0);
  const framework = host.dataset.framework === 'react' ? 'react' : 'angular';
  const name = host.dataset.name;
  const change = (detail: Framework) =>
    host.dispatchEvent(new CustomEvent('framework', { detail }));
  const current = examples[selected];
  return (
    <>
      <div className="example-control">
        <div className="picker" role="group" aria-label={name + ' examples'}>
          {examples.map(({ id, Icon, label }, i) => (
            <button
              key={id}
              aria-pressed={i === selected}
              onClick={() => choose(i)}
            >
              <Icon aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        <div
          className="platform"
          role="group"
          aria-label={name + ' code framework'}
        >
          <button
            aria-pressed={framework === 'angular'}
            onClick={() => change('angular')}
          >
            <AngularMark />
            Angular
          </button>
          <button
            aria-pressed={framework === 'react'}
            onClick={() => change('react')}
          >
            <ReactMark />
            React
          </button>
        </div>
      </div>
      <div className="ex" id={'example-' + current.id}>
        <Pair key={current.id} example={current} framework={framework} />
      </div>
    </>
  );
}

export function registerHomeExamples(
  id: string,
  examples: Example[],
  Details?: ComponentType
) {
  registerPreview('tp-home-' + id, (host) => (
    <>
      <Examples examples={examples} host={host} />
      {Details && <Details />}
    </>
  ));
}
