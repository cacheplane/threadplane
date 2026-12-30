'use client';

import { createElement, useState } from 'react';
import Script from 'next/script';
import { RotateCcw } from 'lucide-react';
import type { ChatGuide } from '../../../lib/chat-guides';
import {
  DELAY_MS,
  QUESTION,
  REPLY,
  tokensForReply,
  type ChatView,
  type LocalReply,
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

export function ConversationPreview({
  framework,
  nextReply,
  generation,
  view,
  scenario,
  answer,
  guide,
  variant,
}: {
  framework: Framework;
  nextReply?: string;
  generation: number;
  view?: ChatView;
  scenario?: LocalReply;
  answer?: 'new' | 'saved';
  guide?: ChatGuide;
  variant?: string;
}) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="qs-preview">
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
      {guide?.group === 'render' &&
        (guide.slug === 'specs' || guide.slug === 'registry') && (
          <link
            rel="stylesheet"
            href="/quickstart/render/cards.css"
            precedence="library"
          />
        )}
      {guide?.group === 'render' && guide.slug === 'quickstart' && (
        <link
          rel="stylesheet"
          href="/quickstart/render/plan.css"
          precedence="library"
        />
      )}
      {guide?.group === 'render' &&
        (guide.slug === 'introduction' || guide.slug === 'how-it-works') && (
          <link
            rel="stylesheet"
            href="/quickstart/flight-chart.css"
            precedence="library"
          />
        )}
      {guide?.group === 'props' && (
        <link
          rel="stylesheet"
          href="/quickstart/forecast.css"
          precedence="library"
        />
      )}
      {(guide?.group === 'rich' ||
        guide?.group === 'a2ui' ||
        guide?.slug === 'json-render-vs-a2ui') && (
        <link
          rel="stylesheet"
          href="/chat-gallery/catalog.css"
          precedence="library"
        />
      )}
      {framework === 'react' && guide?.slug === 'catalog' && (
        <link
          rel="stylesheet"
          href="/a2ui-gallery/foundation.css"
          precedence="library"
        />
      )}
      {guide && guide.group !== 'props' && (
        <link
          rel="stylesheet"
          href="/chat-gallery/guide.css"
          precedence="library"
        />
      )}
      {/* A workspace remount can join an in-flight script (onLoad) or reuse
          an already loaded one (onReady). */}
      <Script
        type="module"
        crossOrigin="anonymous"
        src="/chat-gallery/quickstart.js"
        onLoad={() => setReady(true)}
        onReady={() => setReady(true)}
        onError={() => setFailed(true)}
      />
      {ready &&
        createElement('tp-quickstart-chat', {
          key:
            framework + generation + (scenario ?? answer ?? guide?.slug ?? ''),
          'data-framework': framework,
          'data-reply': nextReply,
          'data-view': view,
          'data-scenario': scenario,
          'data-answer': answer,
          'data-guide': guide?.slug,
          'data-group': guide?.group,
          'data-variant': variant,
          'data-replay':
            guide?.group === 'props' && generation > 0 ? 'true' : undefined,
        })}
      {(!guide || failed) && (
        <div className="qs-seed">
          {scenario || answer || guide ? null : (
            <>
              <span>{QUESTION}</span>
              {REPLY}
            </>
          )}
          {failed && (
            <span role="status">
              The preview couldn’t load. You can run the example locally.
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function QuickstartChat({ framework }: { framework: Framework }) {
  const [reply, setReply] = useState(REPLY);
  const [generation, setGeneration] = useState(0);
  const nextReply = reply.trim() || REPLY;
  return (
    <figure className="qs-live" aria-label="Try the scripted conversation">
      <div className="qs-conversation">
        <div className="qs-bar">
          {framework === 'angular' ? 'Angular' : 'React'} chat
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
        </div>
        <ConversationPreview
          generation={generation}
          framework={framework}
          nextReply={nextReply}
        />
      </div>
      <div className="qs-script">
        <ReplySource framework={framework} reply={nextReply} />
        <label className="qs-edit">
          Change the next reply
          <input
            value={reply}
            maxLength={80}
            placeholder={REPLY}
            onChange={(event) => setReply(event.target.value)}
          />
        </label>
      </div>
    </figure>
  );
}
