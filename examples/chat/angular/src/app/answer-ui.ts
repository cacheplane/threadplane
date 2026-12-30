import type { ChatAnswerUiRenderer, Message } from '@threadplane/angular/chat';
import { answerUi } from '@threadplane/answer-ui/angular/chat';

/**
 * The value every demo surface passes to `[answerUi]`. `accepts` is the
 * authorization, and the shell decides it by provenance (see
 * `shell/answer-ui-provenance.ts`). Calling this loads nothing: the
 * renderer, the compiler, the runtime and the guest engine start loading
 * together when the first accepted block's fence opens, and none of them
 * ever sends a request to a model.
 *
 * The import is the chat entry, `@threadplane/answer-ui/angular/chat`,
 * on purpose. `@threadplane/answer-ui/angular` also exports the
 * renderer, and Angular's bundler puts a module in the first download when
 * the first download reaches it statically, used or not.
 */
export function demoAnswerUi(accepts: (message: Message) => boolean): ChatAnswerUiRenderer {
  // This demo connects to a standard LangGraph endpoint.
  return answerUi<Message>({ accepts, syncControls: false });
}
