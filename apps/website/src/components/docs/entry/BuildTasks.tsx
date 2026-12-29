'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import {
  ArrowRight,
  ChevronRight,
  CircleCheck,
  History,
  MessageSquareText,
  Plug,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import type { DocsFramework } from '@threadplane/cockpit-registry/docs-routes';
import {
  QUESTION,
  REPLY,
  DELAY_MS,
  tokensForReply,
} from '../../../lib/quickstart-example';
import { useDocsFramework } from '../../../lib/use-docs-framework';
import { ChatReplay } from '../../blog/figures/ChatReplay';
import { ChatRows } from '../../blog/figures/ChatRows';
import { useRadioGroup } from '../../blog/figures/use-radio-group';
import { useReplay } from '../../blog/figures/use-replay';

function Example({
  children,
  caption,
  guide,
  action,
}: {
  children: ReactNode;
  caption: string;
  guide: string;
  action: string;
}) {
  const framework = useDocsFramework();
  return (
    <figure className="docs-task-example">
      <div className="docs-task-scene">{children}</div>
      <figcaption>
        <p>{caption}</p>
        <Link href={`/docs/${framework}/${guide}`}>
          {action} <ArrowRight aria-hidden="true" size={18} />
        </Link>
      </figcaption>
    </figure>
  );
}

function Exchange({ question, reply }: { question: string; reply: string }) {
  return (
    <ChatRows
      rows={[
        { role: 'user', text: question },
        { role: 'assistant', text: reply },
      ]}
    />
  );
}

const tokens = tokensForReply(REPLY);

function FirstChat({ framework }: { framework: DocsFramework }) {
  const { shown, playing, replay } = useReplay(tokens.length, DELAY_MS);
  return (
    <Example
      caption="A test agent streams this reply one word at a time. You don’t need a model key."
      guide="getting-started/quickstart"
      action={`Open the ${
        framework === 'react' ? 'React' : 'Angular'
      } quickstart`}
    >
      <div aria-busy={playing} aria-live="polite" aria-atomic="true">
        <Exchange question={QUESTION} reply={tokens.slice(0, shown).join('')} />
      </div>
      <button className="docs-task-replay" type="button" onClick={replay}>
        <RotateCcw size={16} aria-hidden="true" />
        Replay
      </button>
    </Example>
  );
}

function Connect({ framework }: { framework: DocsFramework }) {
  const { selected, radioProps } = useRadioGroup(2);
  const react = framework === 'react';
  const adapter = selected === 0 ? 'langgraph' : 'ag-ui';
  const options =
    adapter === 'langgraph'
      ? `  apiUrl: 'http://localhost:2024',\n  assistantId: '${
          react ? 'trip' : 'chat'
        }',`
      : `  url: 'http://${react ? '127.0.0.1' : 'localhost'}:3000/agent',`;

  return (
    <Example
      caption="Keep the chat and change the session factory to connect to your backend."
      guide={`${adapter}/getting-started/quickstart`}
      action={selected === 0 ? 'Connect LangGraph' : 'Connect AG-UI'}
    >
      <div className="docs-task-toggle" role="radiogroup" aria-label="Adapter">
        <button type="button" {...radioProps(0)}>
          LangGraph
        </button>
        <button type="button" {...radioProps(1)}>
          AG-UI
        </button>
      </div>
      <pre aria-live="polite">
        <code>
          {'import { createSession } from '}
          <strong>{`'@threadplane/${adapter}';`}</strong>
          {'\n\nconst session = createSession({\n'}
          <strong>{options}</strong>
          {'\n});'}
        </code>
      </pre>
    </Example>
  );
}

// The matte-paper case from the Print studio example, with two designs.
function Quote() {
  const [copies, setCopies] = useState(30);
  return (
    <Example
      caption="With Answer UI, you can change the quantity inside the reply. The browser recalculates the total."
      guide="render/guides/answer-ui?mode=run"
      action="Run the print studio example"
    >
      <div className="docs-task-quote">
        <label>
          Matte copies <strong>{copies}</strong>
          <input
            type="range"
            aria-label="Matte copies"
            min={10}
            max={100}
            value={copies}
            onChange={(e) => setCopies(e.currentTarget.valueAsNumber)}
          />
        </label>
        <p>
          {copies} × $2 + $30 for two designs
          <output aria-label="Order total">${copies * 2 + 30}</output>
        </p>
      </div>
    </Example>
  );
}

function Approval() {
  const [approved, decide] = useState<boolean | null>(null);
  return (
    <Example
      caption="A LangGraph interrupt pauses the refund. Either choice resumes the same run with your decision."
      guide="langgraph/guides/interrupts"
      action="Build an approval flow"
    >
      <ChatReplay
        label="Example refund"
        turns={[]}
        decision={
          approved === null
            ? {
                title: 'Refund $47.50 for a duplicate charge?',
                note: 'Test customer cus_a8x2k',
                actions: [
                  { id: 'approve', label: 'Approve' },
                  { id: 'decline', label: 'Decline' },
                ],
                onSelect: (id) => decide(id === 'approve'),
              }
            : null
        }
        after={
          approved !== null && (
            <>
              <p>{approved ? 'Refund approved.' : 'Refund declined.'}</p>
              <code>{`{ approved: ${approved} }`}</code>
              <button
                className="docs-task-replay"
                type="button"
                onClick={() => decide(null)}
              >
                <RotateCcw size={16} aria-hidden="true" />
                Try again
              </button>
            </>
          )
        }
      />
    </Example>
  );
}

const trips = [
  { label: 'Portland', question: QUESTION, reply: REPLY },
  {
    label: 'Oregon coast',
    question: 'Can we spend Sunday at the coast?',
    reply: 'Let’s head to Cannon Beach.',
  },
];

function Resume() {
  const { selected, radioProps } = useRadioGroup(trips.length);
  return (
    <Example
      caption="Your app keeps the thread ID. LangGraph uses it to load the saved messages when you return."
      guide="langgraph/guides/persistence"
      action="Open a saved conversation"
    >
      <div
        className="docs-task-toggle"
        role="radiogroup"
        aria-label="Saved conversations"
      >
        {trips.map(({ label }, i) => (
          <button key={label} type="button" {...radioProps(i)}>
            {label}
          </button>
        ))}
      </div>
      <div aria-live="polite" aria-atomic="true">
        <Exchange {...trips[selected]} />
      </div>
    </Example>
  );
}

const tasks = [
  { label: 'Chat without a backend', Icon: MessageSquareText, View: FirstChat },
  { label: 'Connect an agent', Icon: Plug, View: Connect },
  {
    label: 'Build an interactive answer',
    Icon: SlidersHorizontal,
    View: Quote,
  },
  { label: 'Review a tool call', Icon: CircleCheck, View: Approval },
  { label: 'Resume a conversation', Icon: History, View: Resume },
];

export function BuildTasks() {
  const framework = useDocsFramework();
  const { selected, radioProps } = useRadioGroup(tasks.length);
  const { View } = tasks[selected];

  return (
    <div className="docs-task-board">
      <div
        className="docs-task-list"
        role="radiogroup"
        aria-labelledby="docs-heading"
      >
        {tasks.map(({ label, Icon }, i) => (
          <button key={label} type="button" {...radioProps(i)}>
            <Icon aria-hidden="true" size={20} />
            {label}
            <ChevronRight aria-hidden="true" size={18} />
          </button>
        ))}
      </div>
      <View framework={framework} />
    </div>
  );
}
