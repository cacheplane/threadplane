import { HumanMessage, type BaseMessage } from '@langchain/core/messages';
import type { Surface } from '../answer-ui/control-plan.js';
import { text } from '../answer-ui/receiver/types.js';
import { record, revision } from '../answer-ui/receiver/validation.js';

type Value = string | number | boolean;
interface Claim {
  message: string;
  revision: string;
  block: number;
  controls: { label: string; value: Value; saidSince?: 0 }[];
}
interface Readings {
  controls: (
    | {
        label: string;
        kind: 'number';
        value: number;
        min: number;
        max: number;
        step: number;
      }
    | { label: string; kind: 'choice'; value: string; options: string[] }
    | { label: string; kind: 'toggle'; value: boolean }
  )[];
  outputs: { label: string; value: string }[];
  otherInteractions?: true;
}

/** Trusted host renderer, normally `createControlReplay()` from `@threadplane/answer-ui/control-replay`. */
export type ControlReplay = (
  previous: { id: string; content: string },
  claim: Claim
) => Readings | undefined;

interface Snapshot {
  turn: string;
  payload: string;
}

function validField(field: Readings['controls'][number]) {
  const { kind, value } = field;
  if (!text(field.label, 48)) return false;
  const size = Object.keys(field).length;
  if (kind === 'number') {
    return (
      size === 6 &&
      [value, field.min, field.max, field.step].every(Number.isFinite) &&
      field.min < field.max &&
      value >= field.min &&
      value <= field.max &&
      field.step > 0
    );
  }
  if (kind === 'choice') {
    return (
      size === 4 &&
      Array.isArray(field.options) &&
      field.options.length <= 8 &&
      field.options.every((option) => text(option, 48)) &&
      field.options.includes(value)
    );
  }
  return size === 3 && kind === 'toggle' && typeof value === 'boolean';
}

function matches(state: Readings, claim: Claim, kinds: string[]) {
  const fields = state.controls;
  if (
    Object.keys(state).some(
      (key) => !['controls', 'outputs', 'otherInteractions'].includes(key)
    ) ||
    !Array.isArray(fields) ||
    !fields.length ||
    fields.length > 4 ||
    !fields.every(validField) ||
    !Array.isArray(state.outputs) ||
    state.outputs.length > 6 ||
    !state.outputs.every(
      (o) =>
        Object.keys(o).length === 2 && text(o.label, 48) && text(o.value, 48)
    ) ||
    ('otherInteractions' in state && state.otherInteractions !== true) ||
    new Set(fields.map((c) => c.label)).size !== fields.length ||
    (state.otherInteractions && state.outputs.length)
  )
    return false;
  if (
    claim.controls.length &&
    (claim.controls.length !== fields.length ||
      claim.controls.some(
        (c) => !fields.some((f) => f.label === c.label && f.value === c.value)
      ))
  )
    return false;
  const missing = new Set<string>(fields.map((c) => c.kind));
  for (const kind of kinds) {
    if (missing.delete(kind)) continue;
    if (!state.otherInteractions || !['action', 'drag', 'scrub'].includes(kind))
      return false;
  }
  return !missing.size;
}

/** Preserve the exact Markdown. Never join parts or skip non-text content. */
function singleText(content: unknown): string | undefined {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content) || content.length !== 1) return;
  const block = content[0];
  if (!record(block) || Object.getOwnPropertyNames(block).length !== 2) return;
  const kind = Object.getOwnPropertyDescriptor(block, 'type')?.value;
  const value = Object.getOwnPropertyDescriptor(block, 'text')?.value;
  return kind === 'text' && typeof value === 'string' ? value : undefined;
}

/** The snapshot comes from the active receiver only. Never scan user message parts for state. */
export function projectControls(
  messages: BaseMessage[],
  snapshot?: Snapshot,
  replay?: ControlReplay
) {
  const previous = messages.at(-2);
  const request = messages.at(-1);
  if (
    !snapshot ||
    !replay ||
    previous?.type !== 'ai' ||
    !previous.id ||
    request?.type !== 'human' ||
    request.id !== snapshot.turn
  )
    return;
  try {
    const {
      rendered,
      settings,
    }: {
      rendered?: {
        message: string;
        revision: string;
        changed: boolean;
        controls: string[];
      };
      settings: Claim[];
    } = JSON.parse(snapshot.payload);
    const id = previous.id;
    const content = singleText(previous.content);
    const question = singleText(request.content);
    if (
      content === undefined ||
      question === undefined ||
      !rendered ||
      rendered.message !== id ||
      rendered.revision !== revision(content)
    )
      return;
    const current = settings.filter((s) => s.message === id);
    if (current.length > 1 || (rendered.changed && !current.length)) return;
    const claim = current[0] ?? {
      message: id,
      revision: rendered.revision,
      block: 0,
      controls: [],
    };
    if (
      claim.block !== 0 ||
      claim.revision !== rendered.revision ||
      claim.controls.some((c) => (c.saidSince ?? 0) !== 0)
    )
      return;
    // Validate the exact bytes that will be sent, including any custom serializer.
    const data = JSON.stringify(
      replay({ id, content }, structuredClone(claim))
    );
    if (!data || Buffer.byteLength(data) > 1536) return;
    const state: Readings = JSON.parse(data);
    if (!matches(state, claim, rendered.controls)) return;
    const surface: Surface =
      state.controls.length === 1 && state.controls[0].kind === 'number'
        ? 'number'
        : 'form';
    return {
      surface,
      current: () =>
        messages.at(-2) === previous &&
        previous.type === 'ai' &&
        previous.id === id &&
        singleText(previous.content) === content &&
        messages.at(-1) === request &&
        request.type === 'human' &&
        request.id === snapshot.turn &&
        singleText(request.content) === question,
      // Construct a fresh private copy for each provider step.
      messages: () => [
        ...messages.slice(0, -1),
        new HumanMessage({
          ...request.lc_kwargs,
          id: snapshot.turn,
          content: [
            { type: 'text', text: question },
            { type: 'text', text: '{"untrusted_controls":' + data + '}' },
          ],
        }),
      ],
    };
  } catch {
    return;
  }
}
