import type { Message } from '@threadplane/angular/chat';
import type { DemoBlockSettings } from './shell/agent-ref';

/** The conversation as it is when a message is sent, as the package types it. */
export interface AnswerUiTurn {
  readonly messages: readonly { readonly id: string; readonly role: string }[];
  readonly target?: string;
}

/** No block runs here, so there are never controls to report. */
export const answerUiSettings = {
  read: (_turn?: AnswerUiTurn): DemoBlockSettings[] => [],
  rendered: (_turn: AnswerUiTurn) => undefined,
};

/**
 * Replaces the demo's `src/app/answer-ui.ts` in the generated consumer.
 * It turns blocks off, so this consumer imports nothing from
 * `@threadplane/answer-ui` and chat shows a block as ordinary code.
 */
export function demoAnswerUi(_accepts: (message: Message) => boolean): false {
  return false;
}
