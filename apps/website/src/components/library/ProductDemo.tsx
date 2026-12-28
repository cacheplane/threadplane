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
  const command =
    slug === 'answer-ui'
      ? 'npm ls @threadplane/' + fw + ' @threadplane/answer-ui'
      : slug === 'a2ui'
      ? 'npm install --save-exact ' +
        (fw === 'angular'
          ? ['angular', 'a2ui']
          : ['react', 'core', 'content', 'a2ui']
        )
          .map((pkg) => '@threadplane/' + pkg + '@0.5.0-rc.5')
          .join(' ')
      : commands[
          slug === 'ag-ui'
            ? 'ag_ui'
            : slug === 'langgraph'
            ? 'langgraph'
            : 'fake'
        ];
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
        {slug === 'answer-ui' && (
          <p>
            Check your package versions first. Chat needs a matching Answer UI
            release after 0.5.0-rc.5 to run these blocks.
          </p>
        )}
        {slug === 'a2ui' && (
          <p>
            The A2UI 1.0 examples use the 0.5.0-rc.5 prerelease. Pin all
            Threadplane packages to this version.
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
              'In my ' + name + ' app, use @threadplane/' + fw + '. ' + prompt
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
          <CopyExample
            label={slug === 'answer-ui' ? 'version check' : 'install command'}
            text={command}
          />
        </div>
        <pre>{command}</pre>
      </div>
    </section>
  );
}
