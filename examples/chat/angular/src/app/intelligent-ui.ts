import type { ChatIntelligentUiRenderer, Message } from '@threadplane/angular/chat';
import {
  createAnswerSettings,
  intelligentUiRenderer,
  type IntelligentUiRendererOptions,
} from '@threadplane/intelligent-ui/angular/chat';

/**
 * Where `ng build` and `ng serve` put the engine's browser runtime: the entry,
 * its worker and the two WebAssembly files, copied unchanged from the built
 * `@threadplane/intelligent-ui` package (see the `assets` of this project's
 * build target). The worker and the WebAssembly files are located relative to
 * the entry, so the entry is loaded from that directory as a native module
 * and is not bundled.
 */
const RUNTIME_DIRECTORY = 'intelligent-ui-runtime/';

type RuntimeLoader = NonNullable<NonNullable<IntelligentUiRendererOptions<Message>['options']>['loadRuntime']>;

const loadRuntime: RuntimeLoader = () => {
  const entry = new URL(`${RUNTIME_DIRECTORY}index.js`, document.baseURI).href;
  return import(/* @vite-ignore */ entry) as ReturnType<RuntimeLoader>;
};

/**
 * Where people left the controls of the blocks on screen. The blocks write
 * it, and the shell reads it only when a message, a regenerate or an edit is
 * sent. Moving a control sends nothing.
 */
export const answerSettings = createAnswerSettings();

/**
 * The value every demo surface passes to `[intelligentUi]`. `accepts` is the
 * authorization, and the shell decides it by provenance (see
 * `shell/intelligent-ui-provenance.ts`). Calling this loads nothing: the
 * renderer, the compiler, the runtime and the guest engine start loading
 * together when the first accepted block's fence opens, and none of them
 * ever sends a request to a model.
 *
 * The import is the chat entry, `@threadplane/intelligent-ui/angular/chat`,
 * on purpose. `@threadplane/intelligent-ui/angular` also exports the
 * renderer, and Angular's bundler puts a module in the first download when
 * the first download reaches it statically, used or not.
 */
export function demoIntelligentUi(accepts: (message: Message) => boolean): ChatIntelligentUiRenderer {
  return intelligentUiRenderer<Message>({ accepts, settings: answerSettings, options: { loadRuntime } });
}
