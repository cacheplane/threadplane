import { A2uiMessageSurfaces, a2uiBasicCatalog } from '@threadplane/react/a2ui';
import type { MessageGenerativeUi } from '@threadplane/react/chat';
import { answerUi } from '@threadplane/answer-ui/react/chat';
import type { Shell } from './shell';

/**
 * The three renderers of the stock transcript. Call it once, outside render:
 * `Chat` expects a stable `generativeUi`.
 *
 * - `registry`: a JSON Render spec is drawn with the A2UI basic catalog, the
 *   component names the graph's JSON Render prompt uses and the registry the
 *   Angular example passes to `[views]`.
 * - `handlers`: setting it, even empty, makes each spec tree interactive.
 *   Every dashboard then keeps state of its own, seeded from its spec, and
 *   its inputs write there: a filter updates the dashboard in place and
 *   asks the model nothing. Name an action here to let a spec's `on`
 *   bindings run it.
 * - `renderA2ui`: an `---a2ui_JSON---` message becomes its surfaces, and a
 *   button's action goes back to the agent as a user turn.
 * - `answerUi`: `answer-ui-v1` blocks of the answers the shell
 *   authorizes by provenance. Calling `answerUi()` loads nothing; the
 *   renderer, the compiler and the worker load with the first such block.
 */
export function createGenerativeUi(
  shell: Pick<Shell, 'accepts' | 'sendAction'>
): MessageGenerativeUi {
  return {
    registry: a2uiBasicCatalog(),
    handlers: SPEC_HANDLERS,
    renderA2ui: (content) => (
      <A2uiMessageSurfaces
        content={content}
        onAction={(action) => shell.sendAction(action)}
      />
    ),
    answerUi: answerUi({
      accepts: shell.accepts,
      // The standard LangGraph endpoint only supports local rendering.
      syncControls: false,
    }),
  };
}

/** No spec action is allowed yet; the stable identity keeps `Chat` from re-rendering. */
const SPEC_HANDLERS: NonNullable<MessageGenerativeUi['handlers']> =
  Object.freeze({});

/**
 * The graph's two generative UI tools. Their calls produce a surface, not
 * text, so the transcript hides their rows.
 */
export const GENUI_TOOL_NAMES: readonly string[] = [
  'render_a2ui_surface',
  'generate_json_render_spec',
];
