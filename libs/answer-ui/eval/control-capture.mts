import { authoredControls, compileMessage } from '../src/page-compiler.js';
import { acceptsInput, mergeUpdate } from '../src/protocol.js';
import { createControlReporter } from '../src/rendered-controls.js';
import { createRuntime } from '../src/runtime.js';
import {
  chatSettings,
  type ControlSource,
  type AnswerUiControl,
} from '../src/settings.js';
import { viewChange } from '../src/view-input.js';
import { carried } from '../src/view/codes.js';
import { revisionOf } from './control-evidence.mts';
import { readReply } from './reply.js';
import {
  receiveControls,
  type ReceiverMessage,
  type VerifiedControls,
  type VerifiedPrefix,
} from '../../middleware/src/answer-ui/receiver/index.js';

export { receiveControls, type VerifiedControls };
export type { ReceiverControl } from '../../middleware/src/answer-ui/receiver/index.js';

/** Exercise the transport envelope and verified scope in a fixture. */
export async function receiveCapture(
  transport: 'native' | 'agui',
  prefix: VerifiedPrefix,
  next: ReceiverMessage,
  data: ReturnType<Awaited<ReturnType<typeof createControlCapture>>>,
  run: (controls: VerifiedControls | undefined) => Promise<void>
) {
  const packet =
    transport === 'native'
      ? { input: { messages: [next] }, threadplane_answer_ui: data }
      : {
          threadId: prefix.binding.thread,
          messages: [...prefix.messages, next],
          forwardedProps: { threadplane_answer_ui: data },
        };
  await receiveControls(
    packet,
    { enabled: true, mode: 'answer-ui', transport, prefix },
    run
  );
  return packet;
}

/** Offline fixture driver. Apply actual edits in order, then take the same
 * snapshot as a completed chat turn. An edit never supplies a measured output. */
export async function createControlCapture() {
  const engine = await createRuntime();
  return (
    reply: { id: string; content: string },
    edits: readonly AnswerUiControl[]
  ) => {
    const blocks = readReply(reply.content, reply.id).parts.filter(
      (p) => p.type === 'answer-ui'
    );
    const [part] = blocks;
    if (blocks.length !== 1 || part.reason)
      throw Error('Expected one complete block');
    let source: ControlSource | undefined;
    const hook = {
      version: 1,
      register(next: ControlSource) {
        source = next;
        return () => {
          source = undefined;
        };
      },
    };
    const message = {
      ...reply,
      role: 'assistant',
      delivery: { phase: 'complete', outcome: 'success', generation: reply.id },
    };
    const { controlBinding } = chatSettings({}, hook, message, part);
    const reporter = createControlReporter(authoredControls);
    const guest = engine.open();
    try {
      let frame = compileMessage(reply.content)[0]
        ?.map((p) => guest.install(p))
        .at(-1);
      if (!frame || guest.clocks().length)
        throw Error('Expected a static control fixture');
      reporter.frame(controlBinding, frame, true);
      for (const { label, value } of edits) {
        const at = frame.nodes.flatMap((node, index) =>
          node.type === 'view'
            ? node.items.flatMap((item, i) =>
                item.label === label && item.change ? [{ index, i, item }] : []
              )
            : []
        );
        if (at.length !== 1) throw Error('Missing or ambiguous control');
        const [{ index, i, item }] = at;
        // The input channel carries indices and booleans as numbers. A
        // malformed fixture must not silently exercise a different setting.
        const valid =
          item.tag === 'select' || item.tag === 'choice'
            ? typeof value === 'string'
            : item.type === 'checkbox'
            ? typeof value === 'boolean'
            : typeof value === 'number' &&
              Number.isFinite(value) &&
              carried(value) === value;
        if (!valid) throw Error('Invalid control edit');
        const setting =
          typeof value === 'string' ? item.options?.indexOf(value) : value;
        if (
          setting === undefined ||
          (typeof value === 'string' && setting === -1)
        )
          throw Error('Unknown option');
        const input = viewChange(i, setting);
        if (!acceptsInput(frame.nodes[index], input))
          throw Error('Invalid control edit');
        reporter.used();
        const next = guest.inputMessage(frame.revision, index, input);
        if ('type' in next || guest.clocks().length)
          throw Error('Refused control edit');
        frame = 'indices' in next ? mergeUpdate(frame, next) : next;
        reporter.frame(controlBinding, frame, true);
      }
      const turn = { mode: 'answer-ui', turnId: 'next', messages: [message] };
      const captured = source?.capture(turn);
      if (!captured?.rendered) throw Error('No eligible control snapshot');
      const revision = revisionOf(reply.content);
      return {
        version: 1,
        rendered: { ...captured.rendered, revision },
        settings: captured.settings.map((block) => ({ ...block, revision })),
      };
    } finally {
      reporter.release();
      guest.dispose();
    }
  };
}
