import { Component } from '@angular/core';
import { ChatComponent } from '@threadplane/angular/chat';
import { injectAgent } from '@threadplane/angular';
import { ExampleChatLayoutComponent } from '@threadplane/example-layouts';

/**
 * Streaming demo — simplest possible @threadplane/angular/chat integration with AG-UI.
 *
 * Retrieves the agent with injectAgent() (provided by provideAgent, or by
 * provideFakeAgent in a test) and passes it to the prebuilt <chat> composition. The
 * composition handles message rendering, input, typing indicator, and error
 * display internally.
 *
 * Demonstrates the chat-runtime decoupling: same <chat> composition as the
 * LangGraph cockpit, AG-UI runtime instead of LangGraph.
 */
@Component({
  selector: 'app-streaming',
  standalone: true,
  imports: [ChatComponent, ExampleChatLayoutComponent],
  template: `
    <example-chat-layout example="ag-ui/streaming"
      title="AG-UI streaming"
      description="Watch an ordinary text reply arrive from the connected AG-UI agent. This example keeps the current conversation until you start a new one. Tools, pauses and uncertain outcomes require a new conversation."
    >
      <chat placeholder="Ask a fictional streaming question…" [welcomeDisabled]="true" main [agent]="agent" class="flex-1 min-w-0">
        <p chatFooterStatus role="status" class="example-submission-status">{{ agent.status() === 'running' ? 'Receiving response…' : agent.error() ? 'Response failed. Try again.' : 'Ready.' }}</p>
      </chat>
    </example-chat-layout>
  `,
})
export class StreamingComponent {
  protected readonly agent = injectAgent();
}
