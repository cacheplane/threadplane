'use client';

import { useState } from 'react';
import { DemoThemeSelector, type DemoTheme } from './DemoThemeSelector';
import { ExampleLink } from '../docs/FrameworkDocsLink';
import { Container } from '../ui/Container';
import { Section } from '../ui/Section';
import {
  CapabilityIllustration,
  type Capability,
} from './CapabilityIllustration';

const capabilities: ReadonlyArray<{
  id: Capability;
  title: string;
  lead: string;
  description: string;
  link: string;
  href: string;
  reactHref?: string;
}> = [
  {
    id: 'persistent',
    title: 'Persistent.',
    lead: 'Keep the conversation.',
    description:
      'Return to saved threads with their messages, tools, and context intact.',
    link: 'Explore saved threads',
    href: '/durable-threads',
  },
  {
    id: 'durable',
    title: 'Durable.',
    lead: 'Keep the progress.',
    description:
      'Bring checkpointed progress from your agent backend into the experience.',
    link: 'Understand checkpoints',
    href: '/docs/angular/langgraph/guides/durable-execution',
    reactHref: '/docs/react/langgraph/guides/durable-execution',
  },
  {
    id: 'visible',
    title: 'Visible.',
    lead: 'Show the work.',
    description:
      'Make tool calls, progress, and results part of the conversation.',
    link: 'See tool-call rendering',
    href: '/docs/angular/chat/components/chat-tool-calls',
    reactHref: '/docs/react/chat/components/chat-tool-calls',
  },
  {
    id: 'reviewable',
    title: 'Reviewable.',
    lead: 'Make room for a decision.',
    description:
      'Let people approve or redirect an agent before the next action.',
    link: 'Explore human approval',
    href: '/human-in-the-loop',
  },
  {
    id: 'resumable',
    title: 'Resumable.',
    lead: 'Pick up where you left off.',
    description:
      'Continue a paused thread with the context your agent retained.',
    link: 'Explore run recovery',
    href: '/docs/angular/langgraph/guides/persistence#checkpoint-recovery',
    reactHref: '/docs/react/langgraph/guides/persistence',
  },
];

export function Capabilities() {
  const [theme, setTheme] = useState<DemoTheme>('light');
  return (
    <Section
      id="capabilities"
      ariaLabelledBy="capabilities-heading"
      className="capabilities"
    >
      <Container>
        <div className="capabilities-intro">
          <h2 id="capabilities-heading">Agent work, carried through.</h2>
          <p>From the first instruction to the final approval, every step stays connected.</p>
          <DemoThemeSelector
            label="Illustration theme"
            theme={theme}
            onChange={setTheme}
          />
        </div>
        <div className="capabilities-grid">
          {capabilities.map(({ id, title, lead, description, link, href, reactHref }) => (
            <article
              key={id}
              id={`capability-${id}`}
              className="capability-card"
              aria-labelledby={`capability-${id}-heading`}
            >
              <div className="capability-copy">
                <h3 id={`capability-${id}-heading`}>{title}</h3>
                <p>
                  <strong>{lead}</strong>
                  {description}
                </p>
                <ExampleLink href={href} reactHref={reactHref} className="capability-link">
                  {link}
                  <span aria-hidden="true">›</span>
                </ExampleLink>
              </div>
              <CapabilityIllustration capability={id} theme={theme} />
            </article>
          ))}
        </div>
      </Container>
    </Section>
  );
}
