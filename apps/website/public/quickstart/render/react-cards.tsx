'use client';

import {
  RenderSpec,
  type RenderSpecData,
  type RenderViewProps,
} from '@threadplane/react/render';
import { review } from './cards';

export function Card({ props, children }: RenderViewProps) {
  return (
    <article className="report-card">
      <strong>{String(props['title'] ?? '')}</strong>
      {children}
    </article>
  );
}

export function Text({ props }: RenderViewProps) {
  return <span>{String(props['content'] ?? '')}</span>;
}

export function Badge({ props }: RenderViewProps) {
  return <span className="report-badge">{String(props['label'] ?? '')}</span>;
}

export function PlainBadge({ props }: RenderViewProps) {
  return typeof props['label'] === 'string' ? (
    <span>{props['label']}</span>
  ) : null;
}

const registered = { Card, Text, Badge };
const missing = { Card, Text };

export default function App({
  spec = review,
  mode = 'registered',
}: {
  spec?: RenderSpecData;
  mode?: 'registered' | 'missing' | 'plain';
}) {
  return (
    <RenderSpec
      spec={spec}
      registry={mode === 'registered' ? registered : missing}
      fallback={mode === 'plain' ? PlainBadge : undefined}
    />
  );
}
