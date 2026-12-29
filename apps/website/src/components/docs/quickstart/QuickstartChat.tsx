'use client';

import { createElement, useState } from 'react';
import Script from 'next/script';
import { RotateCcw } from 'lucide-react';
import {
  DELAY_MS,
  QUESTION,
  REPLY,
  tokensForReply,
} from '../../../lib/quickstart-example';
import '../../../styles/quickstart.css';

type Framework = 'angular' | 'react';

function ReplySource({
  framework,
  reply,
}: {
  framework: Framework;
  reply: string;
}) {
  const words = tokensForReply(reply).map((word, index, tokens) => (
    <span key={index} className="qs-token">
      <span className="qs-string">{JSON.stringify(word)}</span>
      {index < tokens.length - 1 ? ', ' : ''}
    </span>
  ));
  return (
    <pre className="qs-excerpt">
      {framework === 'angular' ? (
        <code>
          <span className="qs-call">provideFakeAgent</span>
          {'({\n  tokens: ['}
          <span className="qs-words qs-words-angular">{words}</span>
          {'  ],\n  delayMs: '}
          <span className="qs-value">{DELAY_MS}</span>
          {',\n})\n\n'}
          <span className="qs-call">{'<chat '}</span>[agent]=
          <span className="qs-string">"agent"</span>
          <span className="qs-call">{' />'}</span>
        </code>
      ) : (
        <code>
          <span className="qs-value">const</span>
          {' words = ['}
          <span className="qs-words">{words}</span>
          {'];\n\n'}
          <span className="qs-call">{'<AgentProvider'}</span>
          {'\n  createSession={createSession}\n>\n  '}
          <span className="qs-call">{'<Chat />\n</AgentProvider>'}</span>
        </code>
      )}
    </pre>
  );
}

export function QuickstartChat({ framework }: { framework: Framework }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reply, setReply] = useState(REPLY);
  const [generation, setGeneration] = useState(0);
  const nextReply = reply.trim() || REPLY;
  return (
    <figure className="qs-live" aria-label="Try the scripted conversation">
      <link
        rel="stylesheet"
        href="/chat-gallery/chat.css"
        precedence="library"
      />
      <link
        rel="stylesheet"
        href="/chat-gallery/quickstart.css"
        precedence="library"
      />
      <Script
        type="module"
        src="/chat-gallery/quickstart.js"
        onReady={() => setReady(true)}
        onError={() => setFailed(true)}
      />
      <div className="qs-conversation">
        <div className="qs-bar">
          {framework === 'angular' ? 'Angular' : 'React'} chat
          {ready && (
            <button
              type="button"
              data-mdx-chrome
              onClick={() => {
                setReply(REPLY);
                setGeneration((n) => n + 1);
              }}
            >
              <RotateCcw size={15} aria-hidden="true" /> Reset
            </button>
          )}
        </div>
        <div className="qs-preview">
          {ready &&
            createElement('tp-quickstart-chat', {
              key: framework + generation,
              'data-framework': framework,
              'data-reply': nextReply,
            })}
          <div className="qs-seed">
            <span>{QUESTION}</span>
            {REPLY}
            {failed && (
              <span role="status">
                The preview couldn’t load. You can run the example below.
              </span>
            )}
          </div>
        </div>
      </div>
      <div className="qs-script">
        <ReplySource framework={framework} reply={nextReply} />
        {ready && (
          <label className="qs-edit">
            Change the next reply
            <input
              value={reply}
              maxLength={80}
              placeholder={REPLY}
              onChange={(event) => setReply(event.target.value)}
            />
          </label>
        )}
      </div>
    </figure>
  );
}
