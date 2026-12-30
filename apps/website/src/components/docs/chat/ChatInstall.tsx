'use client';

import { useId, useState, type ReactNode } from 'react';
import { LaptopMinimal, RotateCcw } from 'lucide-react';
import { ConversationPreview } from '../quickstart/QuickstartChat';
import '../../../styles/chat-install.css';

const setups = [
  ['local', 'Local', 'Scripted reply in the browser'],
  ['langgraph', 'LangGraph', 'Server URL and assistant ID'],
  ['ag-ui', 'AG-UI', 'Agent endpoint'],
] as const;

export function ChatInstall({ children }: { children: ReactNode }) {
  const name = useId();
  return (
    <div className="chat-install">
      <fieldset data-docs-choice="chat-install">
        <legend className="sr-only">Choose a chat setup</legend>
        {setups.map(([value, label, description]) => (
          <label key={value}>
            <input
              type="radio"
              name={name}
              value={value}
              defaultChecked={value === 'local'}
              aria-label={label}
            />
            {value === 'local' ? (
              <LaptopMinimal size={24} aria-hidden="true" />
            ) : (
              <img src={`/logos/${value}.svg`} alt="" width={24} height={24} />
            )}
            {label}
            <span>{description}</span>
          </label>
        ))}
      </fieldset>
      {children}
    </div>
  );
}

export function InstallChatPreview({
  framework,
}: {
  framework: 'angular' | 'react';
}) {
  const [generation, setGeneration] = useState(0);
  return (
    <div className="qs-conversation">
      <div className="qs-bar">
        Local chat
        <button
          type="button"
          data-mdx-chrome
          aria-label="Reset conversation"
          onClick={() => setGeneration((n) => n + 1)}
        >
          <RotateCcw size={16} aria-hidden="true" />
          Reset
        </button>
      </div>
      <ConversationPreview
        framework={framework}
        generation={generation}
        scenario="instant"
      />
    </div>
  );
}
