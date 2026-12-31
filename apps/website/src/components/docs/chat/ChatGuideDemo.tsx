'use client';

import {
  Children,
  isValidElement,
  useId,
  useState,
  type ReactNode,
} from 'react';
import { RotateCcw } from 'lucide-react';
import type { ChatGuide } from '../../../lib/chat-guides';
import { ConversationPreview } from '../quickstart/QuickstartChat';
import { LayoutFrame } from './ChatLayoutDemo';
import '../../../styles/chat-overview.css';
import '../../../styles/chat-guide-demo.css';

export function ChatGuideDemo({
  framework,
  guide,
  children,
  decision = false,
}: {
  framework: 'angular' | 'react';
  guide: ChatGuide;
  children?: ReactNode;
  decision?: boolean;
}) {
  const name = useId();
  const renderProps = guide.group === 'props';
  const standalone =
    guide.group === 'render' ||
    (guide.group === 'a2ui' && !!guide.section);
  const panel = guide.group === 'panels';
  const tripsOnly = guide.group === 'migrations' && !children;
  const replay = !decision && (renderProps || guide.slug === 'streaming');
  const [selected, select] = useState(
    renderProps ? 'result' : guide.options[0][0]
  );
  const [generation, reset] = useState(0);
  const snippet = decision
    ? children
    : Children.toArray(children).find(
        (child) =>
          isValidElement<{ 'data-view': string }>(child) &&
          child.props['data-view'] === selected
      );
  return (
    <div
      className={
        children ? undefined : panel ? 'chat-layout-run' : 'chat-local-run'
      }
      data-quickstart="chat"
    >
      <figure
        className={
          panel
            ? 'chat-overview chat-layout-demo chat-guide-demo'
            : 'chat-overview chat-guide-demo'
        }
        data-guide={guide.slug}
        data-group={guide.group}
        aria-label={
          decision
            ? 'Choose a forecast'
            : renderProps
            ? 'React render props'
            : tripsOnly
            ? 'Saved trips'
            : guide.label
        }
      >
        <div className="qs-bar">
          {decision ? (
            <span>City selection</span>
          ) : tripsOnly ? (
            <span>Saved trips</span>
          ) : (
            <fieldset>
              <legend className="sr-only">{guide.label}</legend>
              {guide.options.map(([value, label]) => (
                <label key={value}>
                  <input
                    type="radio"
                    name={name}
                    value={value}
                    checked={selected === value}
                    onChange={() => select(value)}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          )}
          {guide.slug !== 'message-model' && (
            <button
              type="button"
              data-mdx-chrome
              aria-label={
                standalone
                  ? 'Reset example'
                  : replay
                  ? 'Replay conversation'
                  : 'Reset conversation'
              }
              onClick={() => {
                if (standalone) select(guide.options[0][0]);
                reset((n) => n + 1);
              }}
            >
              <RotateCcw size={16} aria-hidden="true" />
              <span>{replay ? 'Replay' : 'Reset'}</span>
            </button>
          )}
        </div>
        {panel ? (
          <>
            <LayoutFrame
              framework={framework}
              mode={guide.slug.slice('chat-'.length)}
              variant={selected}
              generation={generation}
            />
            {snippet && <div className="chat-layout-source">{snippet}</div>}
          </>
        ) : (
          <div className="qs-example">
            <div className="qs-conversation">
              <ConversationPreview
                framework={framework}
                generation={generation}
                guide={guide}
                variant={decision ? 'decision' : selected}
              />
            </div>
            {snippet}
          </div>
        )}
      </figure>
    </div>
  );
}
