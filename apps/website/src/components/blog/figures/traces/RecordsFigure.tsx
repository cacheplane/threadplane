'use client';
import { useState, type ReactNode } from 'react';
import { ChatReplay, type ReplayTurn } from '../ChatReplay';
import { Figure } from '../Figure';
import { TraceTimeline, type TraceSpan } from '../TraceTimeline';
import { useRadioGroup } from '../use-radio-group';
import { useReplay } from '../use-replay';
import { tracesScenario as s } from './scenario';

const hidden = s.messages.filter((message) => message.hiddenInChat).length;
const runMs = s.run.reduce((sum, span) => sum + span.ms, 0);

const VIEWS = [
  { id: 'saw', label: 'What I saw', hint: `${s.messages.length - hidden} messages` },
  { id: 'saved', label: 'What we saved', hint: `${s.messages.length} messages · ${hidden} hidden by the chat` },
  { id: 'code', label: 'What my code did', hint: `${(runMs / 1000).toFixed(1)} s · ${s.run.length} spans` },
] as const;

const run: TraceSpan[] = s.run.map((span) =>
  span.label.endsWith(s.toolCall.id) ? { ...span, children: s.attempts } : span,
);

const chatTurns: ReplayTurn[] = [
  { id: 'm1', role: 'user', text: s.request },
  { id: 'wait', role: 'event', busy: true, text: `Spinner for ${Number((runMs / 1000).toFixed(1))} seconds` },
  { id: 'm4', role: 'assistant', text: s.reply },
];

/** "Call ID c7." with the call ID drawn as a tag. */
function withCallTag(text: string): ReactNode[] {
  return text.split(new RegExp(`\\b(${s.toolCall.id})\\b`)).map((part, index) =>
    part === s.toolCall.id ? (
      <code key={index} className="blog-records-call">
        {part}
      </code>
    ) : (
      part
    ),
  );
}

function SawView() {
  const { shown, playing, replay } = useReplay(chatTurns.length);
  const [approved, setApproved] = useState(false);
  const done = shown === chatTurns.length && !playing;
  return (
    <div className="blog-records-chat">
      <ChatReplay
        label="The chat on Friday"
        turns={chatTurns}
        shown={shown}
        decision={
          done && !approved
            ? {
                title: 'Book the 7:10 pm flight?',
                actions: [{ id: 'approve', label: 'Approve' }],
                onSelect: () => setApproved(true),
              }
            : null
        }
        after={
          done && approved ? (
            <div className="blog-records-itinerary">
              <p className="blog-records-itinerary-title">Saturday’s itinerary</p>
              <p>
                <strong>{s.flights.oregon.to}</strong>, Portland, Oregon. I wanted {s.flights.maine.to}.
              </p>
            </div>
          ) : null
        }
      />
      <button
        type="button"
        className="blog-records-replay"
        data-mdx-chrome
        onClick={() => {
          setApproved(false);
          replay();
        }}
      >
        Replay
      </button>
    </div>
  );
}

function SavedView() {
  return (
    <table className="blog-records-table">
      <thead>
        <tr>
          <th scope="col">ID</th>
          <th scope="col">From</th>
          <th scope="col">Message</th>
        </tr>
      </thead>
      <tbody>
        {s.messages.map((message) => (
          <tr key={message.id} data-hidden={String(message.hiddenInChat)}>
            <td>
              <code>{message.id}</code>
            </td>
            <td>{message.from}</td>
            <td>
              {withCallTag(message.text)}
              {message.hiddenInChat ? <span className="blog-records-hidden">Hidden by the chat</span> : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Figure 1 of the traces post: one request, three records of it. The chat
 * view is the server-rendered first state.
 */
export function RecordsFigure() {
  const { selected, radioProps } = useRadioGroup(VIEWS.length);
  const view = VIEWS[selected];
  return (
    <Figure
      number={1}
      width="full"
      caption="The chat showed me two messages. The thread saved four. The trace shows where my eight seconds went."
    >
      <div className="blog-records">
        <div className="blog-records-switch" role="radiogroup" aria-label="Record">
          {VIEWS.map((item, index) => (
            <button
              key={item.id}
              type="button"
              data-mdx-chrome
              aria-labelledby={`records-${item.id}-label`}
              aria-describedby={`records-${item.id}-hint`}
              {...radioProps(index)}
            >
              <span id={`records-${item.id}-label`} className="blog-records-label">
                {item.label}
              </span>
              <span id={`records-${item.id}-hint`} className="blog-records-hint">
                {item.hint}
              </span>
            </button>
          ))}
        </div>
        <div className="blog-records-view" data-records-view={view.id}>
          {view.id === 'saw' ? <SawView /> : null}
          {view.id === 'saved' ? <SavedView /> : null}
          {view.id === 'code' ? <TraceTimeline label="The run, as a trace" spans={run} /> : null}
        </div>
        <p className="blog-records-status sr-only" role="status">
          {selected === 0 ? '' : `${view.label}: ${view.hint}`}
        </p>
      </div>
    </Figure>
  );
}
