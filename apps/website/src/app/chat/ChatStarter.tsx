import Link from 'next/link';
import { CopyButton } from '../../components/docs/CopyButton';
import { Container } from '../../components/ui/Container';
import { Section } from '../../components/ui/Section';
import { ANGULAR_SDK_RELEASE, INSTALL_COMMANDS } from '../../lib/installation';
import { HERO_TRUST_LINE } from '../../lib/positioning';

const STARTER = `import { Component } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';
import { provideFakeAgent } from '@threadplane/angular/testing';

@Component({
  selector: 'app-root',
  imports: [ChatComponent],
  template: '<chat [agent]="agent" />',
})
class App {
  readonly agent = injectAgent();
}

bootstrapApplication(App, {
  providers: [
    provideFakeAgent({ tokens: ['Hello', ' from', ' Threadplane'] }),
  ],
});`;

export function ChatStarter() {
  return (
    <Section id="chat-starter" ariaLabelledBy="chat-starter-heading">
      <Container>
        <div className="chat-starter-grid">
          <div>
            <h2 id="chat-starter-heading">Send your first message</h2>
            <p>{HERO_TRUST_LINE}</p>
            <p>
              In a new Angular app, install Threadplane {ANGULAR_SDK_RELEASE} and replace{' '}
              <code>src/main.ts</code> with this example. Run <code>ng serve</code> and
              send any message. The fake agent streams “Hello from Threadplane”
              locally. No model key is required.
            </p>
            <div className="chat-install">
              <code>{INSTALL_COMMANDS.fake}</code>
              <CopyButton text={INSTALL_COMMANDS.fake} surface="library_landing" />
            </div>
            <p>
              <Link href="/docs/angular/chat/getting-started/try-without-a-backend">Test without a backend</Link>
              {' · '}
              <Link href="/docs/angular/chat/components/chat">ChatComponent reference</Link>
            </p>
          </div>
          <pre tabIndex={0} aria-label="Angular chat example in src/main.ts"><code>{STARTER}</code></pre>
        </div>
        <div className="chat-backends">
          <h3>Which backend should I use?</h3>
          <p>
            Use <Link href="/docs/angular/langgraph/getting-started/quickstart">LangGraph</Link> for
            checkpointed threads and <Link href="/docs/angular/langgraph/guides/interrupts">resumable approvals</Link>.
            Choose <Link href="/docs/angular/ag-ui/getting-started/quickstart">AG-UI</Link> for a compatible event
            endpoint, or <Link href="/docs/angular/chat/guides/writing-an-adapter">write an adapter</Link> for
            your own service. Your backend determines which state survives a reload.
          </p>
          <Link href="/docs/choosing-an-adapter">Compare adapters</Link>
          {' · '}
          <Link href="/blog/build-a-streaming-chat-ui-in-angular-with-langgraph">
            Stream a LangGraph reply in Angular
          </Link>
        </div>
      </Container>
    </Section>
  );
}
