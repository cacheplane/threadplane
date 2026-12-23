import { InlineCode } from './ask-a-human/inline-code';

export interface ChatRow {
  role: 'user' | 'assistant';
  /** Backtick spans render as code. */
  text: string;
  /** The line the approval card leaves after this message, such as “Approved: Issue refund”. */
  record?: string;
}

/** The rows a chat shows for `agent.messages()`, in the kit's transcript style. */
export function ChatRows({ rows }: { rows: readonly ChatRow[] }) {
  return (
    <ol className="blog-chat-log">
      {rows.map((row, index) => (
        <li key={index} className="blog-chat-turn" data-role={row.role}>
          <span className="blog-chat-speaker">{row.role === 'user' ? 'Me' : 'Assistant'}</span>
          <p className="blog-chat-text">
            <InlineCode text={row.text} />
          </p>
          {row.record ? <p className="blog-chat-record">{row.record}</p> : null}
        </li>
      ))}
    </ol>
  );
}
