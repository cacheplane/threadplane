import { Component, computed } from '@angular/core';
import { injectAgent } from '@threadplane/angular';

@Component({
  selector: 'app-run-notice',
  standalone: true,
  template: `
    @if (notice(); as text) {
      <p role="alert">
        {{ text }}
        @if (canRetry()) {
          <button (click)="agent.retry?.()">Try again</button>
        }
      </p>
    }
  `,
})
export class RunNotice {
  protected readonly agent = injectAgent();
  // Offer a retry only when the adapter says one is safe.
  protected readonly canRetry = computed(
    () => this.agent.error()?.recovery === 'retry'
  );
  protected readonly notice = computed(() => {
    const error = this.agent.error();
    if (!error) return null;
    if (error.kind === 'auth') return 'Your session expired. Sign in again.';
    if (error.kind === 'connection') return 'The connection dropped.';
    return 'The agent could not finish this request.';
  });
}
