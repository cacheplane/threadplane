import { TestBed } from '@angular/core/testing';
import { injectAgent } from '@threadplane/angular';
import { provideFakeAgent } from '@threadplane/angular/testing';

// No server and no model: the same injected Agent, over a scripted session.
export async function replyReachesTheTranscript(): Promise<boolean> {
  TestBed.configureTestingModule({
    providers: [provideFakeAgent({ tokens: ['Lisbon', ' in', ' May'], delayMs: 0 })],
  });
  const agent = TestBed.runInInjectionContext(() => injectAgent());

  const outcome = await agent.submit('When should I visit Lisbon?');

  const last = agent.messages().at(-1);
  return outcome === 'success' && last?.role === 'assistant';
}
