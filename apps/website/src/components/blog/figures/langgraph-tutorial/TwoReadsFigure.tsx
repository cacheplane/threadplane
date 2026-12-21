import type { ReactNode } from 'react';
import { BeforeAfter } from '../BeforeAfter';
import { Figure } from '../Figure';
import { langGraphScenario } from './scenario';

const { sidebar, chat } = langGraphScenario.reads;

function Read({
  call,
  field,
  children,
}: {
  call: string;
  field: string;
  children: ReactNode;
}) {
  return (
    <div className="blog-path">
      <p className="blog-path-url">
        <code>{call}</code>
      </p>
      <p className="blog-reads-field">
        <code>{field}</code>
      </p>
      {children}
    </div>
  );
}

/**
 * Figure 2 of the LangGraph tutorial: the two records the app reads. A server
 * component; it ships no JavaScript.
 */
export function TwoReadsFigure() {
  return (
    <Figure
      number={2}
      width="wide"
      caption="The sidebar lists thread metadata. The chat loads one thread’s saved checkpoints. Neither read goes through the other."
    >
      <BeforeAfter
        beforeLabel={sidebar.label}
        afterLabel={chat.label}
        before={
          <Read call={sidebar.call} field={sidebar.field}>
            <ul className="blog-reads-rows">
              {sidebar.rows.map((title) => (
                <li key={title}>{title}</li>
              ))}
            </ul>
          </Read>
        }
        after={
          <Read call={chat.call} field={chat.field}>
            <ol className="blog-chat-log blog-reads-chat">
              {chat.messages.map((turn) => (
                <li
                  key={turn.text}
                  className="blog-chat-turn"
                  data-role={turn.role}
                >
                  <span className="blog-chat-speaker">
                    {turn.role === 'user' ? 'Me' : 'Assistant'}
                  </span>
                  <p className="blog-chat-text">{turn.text}</p>
                </li>
              ))}
            </ol>
          </Read>
        }
      />
    </Figure>
  );
}
