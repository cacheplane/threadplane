import type { Message } from '@threadplane/angular/chat';

/**
 * Replaces the demo's `src/app/answer-ui.ts` in the generated consumer.
 * It turns blocks off, so this consumer imports nothing from
 * `@threadplane/answer-ui` and chat shows a block as ordinary code.
 */
export function demoAnswerUi(_accepts: (message: Message) => boolean): false {
  return false;
}
