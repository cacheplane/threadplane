import type { ChatIntelligentUiRenderer, Message } from '@threadplane/angular/chat';
import type { DemoBlockSettings } from './shell/agent-ref';

/** No block runs here, so there are never controls to report. */
export const answerSettings = { read: (): DemoBlockSettings[] => [] };

/**
 * Replaces the demo's `src/app/intelligent-ui.ts` in the generated consumer.
 * `@threadplane/intelligent-ui` is a private preview, so an application built
 * from the published packages cannot install it. Without a renderer, chat
 * shows a `threadplane-ui-v1` block as ordinary code.
 */
export function demoIntelligentUi(
  _accepts: (message: Message) => boolean
): ChatIntelligentUiRenderer | undefined {
  return undefined;
}
