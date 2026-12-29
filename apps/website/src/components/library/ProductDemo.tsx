'use client';
import { createElement, useEffect, useRef } from 'react';
import { frameworkPreference } from '../../lib/framework-preference';
import { useDocsFramework } from '../../lib/use-docs-framework';
import { AngularMark, ReactMark } from '../ui/FrameworkMarks';
import { CopyExample } from './CopyExample';
import type { Product } from './ProductPage';
import {
  INSTALL_COMMANDS,
  REACT_INSTALL_COMMANDS,
  UI_CANDIDATE_COMMANDS,
  UI_CANDIDATE_VERSION,
} from '../../lib/installation';

export function ProductDemo({
  slug,
  part,
}: {
  slug: Product;
  part: 'examples' | 'catalog';
}) {
  const framework = useDocsFramework();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const change = (e: Event) => {
      const next = (e as CustomEvent).detail;
      if (next === 'react' || next === 'angular')
        frameworkPreference.setPreference(next);
    };
    host.addEventListener('framework', change);
    return () => host.removeEventListener('framework', change);
  }, []);
  return createElement('tp-' + slug + '-product', {
    ref,
    'data-part': part,
    'data-framework': framework,
    id: part === 'catalog' ? 'components' : undefined,
    className: 'pd-' + part,
  });
}

export function Setup({
  slug,
  title,
  prompt,
}: {
  slug: Product;
  title: string;
  prompt: string;
}) {
  const fw = useDocsFramework();
  const commands = fw === 'angular' ? INSTALL_COMMANDS : REACT_INSTALL_COMMANDS;
  const candidate = slug === 'answer-ui' || slug === 'a2ui';
  const command = candidate
    ? UI_CANDIDATE_COMMANDS[fw][slug]
    : commands[slug === 'ag-ui' ? 'ag_ui' : slug === 'langgraph' ? 'langgraph' : 'fake'];
  const path =
    slug === 'answer-ui'
      ? 'render/guides/answer-ui'
      : slug === 'chat'
      ? 'chat/getting-started/try-without-a-backend'
      : slug + '/getting-started/quickstart';
  const name = fw === 'angular' ? 'Angular' : 'React';
  return (
    <section id="get-started" className="pd-wrap pd-setup">
      <div>
        <h2>{title}</h2>
        {candidate && (
          <p>
            Pin all Threadplane packages to {UI_CANDIDATE_VERSION} for these
            examples.{slug === 'answer-ui' && ' Chat includes Answer UI.'}
          </p>
        )}
        <div className="pd-actions">
          <a href={'/docs/' + fw + '/' + path}>
            Open {name}{' '}
            {slug === 'chat' || slug === 'answer-ui' ? 'guide' : 'quickstart'} ↗
          </a>
          <CopyExample
            label="prompt"
            text={
              `In my ${name} app, use @threadplane/${fw}. ` +
              (candidate ? `Pin all Threadplane packages to ${UI_CANDIDATE_VERSION}. ` : '') +
              prompt
            }
          />
        </div>
      </div>
      <div className="pd-install">
        <div className="pd-line">
          <div className="pd-switch" role="group" aria-label="Setup framework">
            <button
              aria-pressed={fw === 'angular'}
              onClick={() => frameworkPreference.setPreference('angular')}
            >
              <AngularMark />
              Angular
            </button>
            <button
              aria-pressed={fw === 'react'}
              onClick={() => frameworkPreference.setPreference('react')}
            >
              <ReactMark />
              React
            </button>
          </div>
          <CopyExample label="install command" text={command} />
        </div>
        <pre>{command}</pre>
      </div>
    </section>
  );
}
