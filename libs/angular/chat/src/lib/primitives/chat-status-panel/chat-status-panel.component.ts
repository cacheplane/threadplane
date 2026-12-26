// libs/angular/chat/src/lib/primitives/chat-status-panel/chat-status-panel.component.ts
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ɵCHAT_HOST_TOKENS as CHAT_HOST_TOKENS } from '@threadplane/angular/chat/shared';
import { injectChatRuntime } from '../../styles/chat-runtime';

/** Meaning of a status panel: a failure, something waiting on the person, a confirmed write, or plain information. */
export type ChatStatusPanelTone = 'danger' | 'warning' | 'success' | 'neutral';

const styles = `
:host {
  --tp-status-tone: var(--tplane-chat-text-muted);
  --tp-status-bg: var(--tplane-chat-surface-alt);
  --tp-status-border: var(--tplane-chat-separator);
  display:flex; flex-direction:column; align-items:flex-start; gap:8px; margin:8px 0; padding:8px 12px;
  border:1px solid var(--tp-status-border);
  border-radius:var(--tplane-chat-radius-card);
  background:var(--tp-status-bg);
  color:var(--tplane-chat-text); font-size:13px; overflow-wrap:anywhere;
  line-height:var(--tplane-chat-line-height-tight);
}
:host([data-tone='danger']) { --tp-status-tone: var(--tplane-chat-error-text); --tp-status-bg: var(--tplane-chat-error-bg); --tp-status-border: var(--tplane-chat-error-border); }
:host([data-tone='warning']) { --tp-status-tone: var(--tplane-chat-warning-text); --tp-status-bg: var(--tplane-chat-warning-bg); --tp-status-border: var(--tplane-chat-warning-border); }
:host([data-tone='success']) { --tp-status-tone: var(--tplane-chat-success-text); --tp-status-bg: var(--tplane-chat-success-bg); --tp-status-border: var(--tplane-chat-success-border); }
.tp-status-panel__lead { margin:0; color:var(--tp-status-tone); font-weight:500; }
.tp-status-panel__actions { display:flex; flex-wrap:wrap; gap:8px; }
.tp-status-panel__actions:empty { display:none; }
@media (forced-colors:active) { :host { border-color:CanvasText; } }
`;

/** A retry button may also appear outside a status panel in a single tool row. */
export const STATUS_PANEL_RETRY_STYLES = `
.tp-tool-activity__retry {
  min-height:32px; padding:4px 12px; border:1px solid var(--tplane-chat-separator);
  border-radius:var(--tplane-chat-radius-sm); background:var(--tplane-chat-surface);
  color:var(--tplane-chat-text); font:inherit; cursor:pointer;
}
.tp-tool-activity__retry:focus-visible { outline:2px solid var(--tplane-chat-focus-ring); outline-offset:2px; }
@media (pointer:coarse) { .tp-tool-activity__retry { min-height:44px; } }
`;

/** Projected content is styled in the component that declares it. */
export const STATUS_PANEL_TEXT_STYLES = '.tp-status-panel > p { margin:0; }';

export const STATUS_PANEL_ERROR_STYLES = `
.tp-tool-activity__error.tp-status-panel > p { color:var(--tplane-chat-error-text); font-weight:500; }
`;

/**
 * The one container for a failed call, a run error, an approval or a receipt.
 * A lead sentence, projected detail, then actions marked `chatStatusPanelActions`.
 * Displays only; it runs nothing. Set `role="alert"` on it for failures only.
 *
 * ```html
 * <chat-status-panel tone="success" lead="Saved.">
 *   <p>Note #4821 in Comparisons.</p>
 *   <button chatStatusPanelActions type="button" (click)="open()">Open note</button>
 * </chat-status-panel>
 * ```
 */
@Component({
  selector: 'chat-status-panel, [chatStatusPanel]',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CHAT_HOST_TOKENS, styles],
  host: { class: 'tp-status-panel', '[attr.data-tone]': 'tone()' },
  template: `@if (lead()) {<p class="tp-status-panel__lead">{{ lead() }}</p>}<ng-content /><div class="tp-status-panel__actions"><ng-content select="[chatStatusPanelActions]" /></div>`,
})
export class ChatStatusPanelComponent {
  protected readonly chatRuntime = injectChatRuntime();
  /** Defaults to `neutral`. The lead sentence carries the meaning; colour only reinforces it. */
  readonly tone = input<ChatStatusPanelTone>('neutral');
  /** Short statement ending in a period, such as "Saved." */
  readonly lead = input<string>();
}
