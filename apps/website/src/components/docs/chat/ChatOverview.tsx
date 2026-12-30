'use client';

import {
  Children,
  isValidElement,
  useId,
  useState,
  type ReactNode,
} from 'react';
import { RotateCcw } from 'lucide-react';
import {
  chatViews,
  localReplies,
  type ChatView,
  type LocalReply,
} from '../../../lib/quickstart-example';
import { ConversationPreview } from '../quickstart/QuickstartChat';
import '../../../styles/chat-overview.css';
import '../../../styles/chat-changelog.css';

const examples = {
  answers: {
    className: 'chat-overview chat-release-demo',
    title: 'Answer UI in new and saved replies',
    legend: 'When did the reply arrive?',
    options: { new: 'New reply', saved: 'Saved thread' },
  },
  views: {
    className: 'chat-overview',
    title: 'One conversation in three views',
    legend: 'Conversation view',
    options: chatViews,
  },
  local: {
    className: 'chat-overview chat-local',
    title: 'Try a scripted reply',
    legend: 'Reply type',
    options: localReplies,
  },
  prompts: {
    className: 'chat-overview chat-local chat-prompts',
    title: 'Coding agent prompts and live chat',
    legend: 'Coding task',
    options: {
      instant: 'Build chat',
      slow: 'Test Stop',
      error: 'Test errors',
    } satisfies Record<LocalReply, string>,
  },
};

interface ExampleProps {
  framework: 'angular' | 'react';
  children?: ReactNode;
}

export function ChatOverview(props: ExampleProps) {
  return <ChatExample {...props} mode="views" />;
}

export function LocalChatExample(props: ExampleProps) {
  return <ChatExample {...props} mode="local" />;
}

export function ChatPrompts(props: ExampleProps) {
  return <ChatExample {...props} mode="prompts" />;
}

export function ChatReleaseDemo(props: ExampleProps) {
  return <ChatExample {...props} mode="answers" />;
}

export function LocalChatRun({
  framework,
  initialReply,
}: Pick<ExampleProps, 'framework'> & {
  initialReply: LocalReply | 'answers';
}) {
  return (
    <div className="chat-local-run" data-quickstart="chat">
      {initialReply === 'answers' ? (
        <ChatReleaseDemo framework={framework} />
      ) : (
        <ChatExample
          framework={framework}
          mode="local"
          initialReply={initialReply}
        />
      )}
    </div>
  );
}

function ChatExample({
  framework,
  children,
  mode,
  initialReply,
}: ExampleProps & {
  mode: keyof typeof examples;
  initialReply?: LocalReply;
}) {
  const name = useId();
  const local = mode === 'local' || mode === 'prompts';
  const codeFirst = mode === 'prompts' || mode === 'answers';
  const { className, title, legend, options } = examples[mode];
  const tabs = Object.entries(options);
  const [selected, setSelected] = useState(
    initialReply ? tabs.findIndex(([key]) => key === initialReply) : 0
  );
  const [generation, setGeneration] = useState(0);
  const key = tabs[selected][0];
  // Keep the highlighted, copyable examples in the Markdown export as well.
  const snippets = Children.toArray(children).filter(isValidElement);

  return (
    <figure className={className} aria-label={title}>
      <div className="qs-bar">
        <fieldset>
          <legend className="sr-only">{legend}</legend>
          {tabs.map(([, label], index) => (
            <label key={label}>
              <input
                type="radio"
                name={name}
                checked={index === selected}
                onChange={() => setSelected(index)}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          data-mdx-chrome
          aria-label="Reset conversation"
          onClick={() => {
            if (mode === 'views') setSelected(0);
            setGeneration((n) => n + 1);
          }}
        >
          <RotateCcw size={16} aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>
      <div className="qs-example">
        {codeFirst && snippets[mode === 'answers' ? 0 : selected]}
        <div className="qs-conversation">
          <ConversationPreview
            framework={framework}
            generation={generation}
            nextReply={
              mode === 'views'
                ? 'Try Case Study Coffee. It’s a short walk from Powell’s.'
                : undefined
            }
            view={mode === 'views' ? (key as ChatView) : undefined}
            scenario={local ? (key as LocalReply) : undefined}
            answer={mode === 'answers' ? (key as 'new' | 'saved') : undefined}
          />
        </div>
        {!codeFirst && snippets[selected]}
      </div>
    </figure>
  );
}
