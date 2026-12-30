'use client';

import { useState } from 'react';
import {
  RenderSpec,
  type ReactRenderRegistry,
  type RenderSpecData,
} from '@threadplane/react/render';
import { plan } from './plan';

const registry: ReactRenderRegistry = {
  Day: ({ props, children }) => (
    <>
      <h2>{String(props['title'])}</h2>
      {children}
    </>
  ),
  Stop: ({ props, emit }) => (
    <button type="button" onClick={() => emit?.('press')}>
      <time>{String(props['time'])}</time> {String(props['name'])}
    </button>
  ),
};

export default function App({ spec = plan }: { spec?: RenderSpecData }) {
  const [choice, setChoice] = useState('Choose a stop');
  const handlers = {
    choose: ({ name }: Record<string, unknown>) =>
      setChoice('Selected · ' + String(name)),
  };

  return (
    <article className="day-plan">
      <RenderSpec spec={spec} registry={registry} handlers={handlers} />
      <output>{choice}</output>
    </article>
  );
}
