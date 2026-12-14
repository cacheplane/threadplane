import { HighlightedCode } from '../HighlightedCode';

const SNIPPET_1 = `import { Component } from '@angular/core';
import { injectAgent, provideAgent } from '@threadplane/angular';
import { createSession } from '@threadplane/langgraph';
import { ChatComponent } from '@threadplane/angular/chat';
import { a2uiRenderer } from '@threadplane/angular/a2ui';

@Component({
  imports: [ChatComponent],
  providers: [
    provideAgent({
      createSession: async (context) =>
        createSession({
          apiUrl: 'http://localhost:2024',
          assistantId: 'chat_agent',
          threadId: context.threadId,
          onThreadId: context.onThreadId,
        }),
    }),
  ],
  template: \`
    <chat
      [agent]="agent"
      [a2ui]="a2ui"
    />
  \`,
})
export class MyChatPage {
  protected readonly agent = injectAgent();
  protected readonly a2ui = a2uiRenderer();
}`;

const SNIPPET_2 = `chat {
  --chat-bg: #f8f9fc;
  --chat-user-bg: #15253E;
  --chat-user-color: #ffffff;
  --chat-assistant-bg: #f0f4ff;
  --chat-font-family: 'Inter', sans-serif;
  --chat-border-radius: 12px;
  --chat-input-border: 1px solid #e4e4e7;
}`;

const SNIPPETS = [
  { title: 'Prebuilt Chat', code: SNIPPET_1, lang: 'typescript' },
  { title: 'Custom Theming', code: SNIPPET_2, lang: 'css' },
];

export async function ChatLandingCodeShowcase({
  showIntroduction = true,
}: { showIntroduction?: boolean } = {}) {
  return (
    <section
      className={showIntroduction ? 'chat-code' : 'library-compact-code'}
    >
      {showIntroduction && (
        <div className="chat-show-intro">
          <div className="show-intro-rail">
            <p className="chat-show-eyebrow">Developer Experience</p>
            <span className="show-intro-rail-line" aria-hidden="true" />
          </div>
          <h2 className="chat-show-heading">
            Full-featured chat in a few lines
          </h2>
        </div>
      )}

      <div className="chat-show-grid">
        {SNIPPETS.map((s) => (
          <div key={s.title} className="chat-show-card">
            <div className="chat-show-card-head">
              <span className="chat-show-card-title">{s.title}</span>
            </div>
            <HighlightedCode code={s.code} lang={s.lang} />
          </div>
        ))}
      </div>
    </section>
  );
}
