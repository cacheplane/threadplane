import { answerUiLimits } from '@threadplane/content/messages';
import { z } from 'zod';
import { checkMessage, compileMessage } from '../src/compiler-api';
import { scoreControlDefaults } from '../src/control-defaults';
import { matchesControlDuration } from '../src/control-duration';
import { createRangeReader } from '../src/control-evidence';
import { preservesControlRange } from '../src/control-range';
import { mergeUpdate, type Frame } from '../src/protocol';
import type { createRuntime } from '../src/runtime';
import { viewChange, viewText } from '../src/view-input';

type Engine = Awaited<ReturnType<typeof createRuntime>>;
type Guest = ReturnType<Engine['open']>;
const name = z.string().trim().min(1).max(160);
const scalar = z.union([z.number(), z.boolean(), z.string().max(512)]);
const message = z.string().max(answerUiLimits().messageUnits);
const labels = z
  .array(name)
  .min(1)
  .max(64)
  .refine((names) => new Set(names).size === names.length);
const check = z.union([
  z.strictObject({ render: name }),
  z.strictObject({ plain: message }),
  z.strictObject({ metric: name, text: z.union([z.string(), z.number()]) }),
  z.strictObject({ duration: name, seconds: z.int().nonnegative() }),
  z.strictObject({ controlValue: name, value: scalar }),
  z.strictObject({ range: name }),
  z.strictObject({ newControl: name, allowed: z.array(scalar).min(1).max(64) }),
  z.strictObject({ control: name }),
  z.strictObject({ change: scalar }),
  z.strictObject({ changed: z.literal(true) }),
  z.strictObject({ preserved: z.union([z.literal(true), labels]) }),
]);
const trajectory = z
  .array(
    z.strictObject({
      answer: message.refine((value) => !!value.trim()),
      checks: z.array(check).min(1).max(64),
    })
  )
  .min(1)
  .max(32);

function items(frames: Frame[]) {
  return frames.flatMap((frame, block) =>
    frame.nodes.flatMap((node, index) =>
      node.type === 'view'
        ? node.items.map((field, item) => ({ block, index, item, field }))
        : []
    )
  );
}
type Fields = ReturnType<typeof items>;
type Edit = { label: string; value: z.infer<typeof scalar> };

function matchingControls(fields: Fields, name: string) {
  return fields.filter(
    ({ field }) =>
      field.label === name && ['input', 'choice', 'select'].includes(field.tag)
  );
}
function control(fields: Fields, name: string) {
  const matches = matchingControls(fields, name);
  if (matches.length !== 1 || matches[0].field.disabled) throw Error();
  return matches[0];
}
function read({ field }: Fields[number]): Edit['value'] {
  if (field.tag === 'select' || field.tag === 'choice') {
    const text = field.options?.[field.value ?? 0];
    if (
      text === undefined ||
      field.options?.filter((v) => v === text).length !== 1
    )
      throw Error();
    return text;
  }
  const value =
    field.type === 'checkbox'
      ? field.checked
      : field.type === 'text'
      ? field.text
      : field.value;
  if (value === undefined) throw Error();
  return value;
}
function inputCode({ field, item }: Fields[number], value: Edit['value']) {
  if (field.tag === 'select' || field.tag === 'choice') {
    if (typeof value !== 'string' || !field.options) throw Error();
    const index = field.options.indexOf(value);
    if (index < 0 || field.options.lastIndexOf(value) !== index) throw Error();
    return viewChange(item, index);
  }
  if (
    (field.type === 'checkbox') !== (typeof value === 'boolean') ||
    (field.type === 'text') !== (typeof value === 'string')
  )
    throw Error();
  return typeof value === 'string'
    ? viewText(item, value)
    : viewChange(item, value);
}
function outputs(fields: Fields) {
  // A control updating its own thumb, text or selection is not a result.
  return JSON.stringify(
    fields
      .filter(
        ({ field }) =>
          !['input', 'select', 'choice', 'button'].includes(field.tag)
      )
      .map(({ field }) => field)
  );
}
function change(frames: Frame[], guests: Guest[], edit: Edit) {
  const { value, label } = edit;
  const target = control(items(frames), label);
  const { block, index } = target;
  const before = outputs(items([frames[block]]));
  const code = inputCode(target, value);
  const frame = frames[block];
  const reply = guests[block].inputMessage(frame.revision, index, code);
  if ('type' in reply) throw Error();
  frames[block] = 'indices' in reply ? mergeUpdate(frame, reply) : reply;
  if (read(control(items(frames), label)) !== value) throw Error();
  return outputs(items([frames[block]])) !== before;
}

/** Run only the closed set of checks above. Never evaluate assertion source
 * or include fixture data in errors, including exceptions from the guest. */
export function testTrajectory(input: unknown, engine: Engine) {
  const parsed = trajectory.safeParse(input);
  if (!parsed.success) throw Error('Invalid Answer UI trajectory');
  let previous:
    | {
        fields: Fields;
        edited: Set<string>;
        range: ReturnType<typeof createRangeReader>;
      }
    | undefined;
  let edits = 0;
  for (const [i, { answer, checks }] of parsed.data.entries()) {
    const guests: Guest[] = [];
    let failure = 'invalid answer';
    try {
      const report = checkMessage(answer);
      if (report.diagnostics.length || report.warnings?.length) throw Error();
      const frames = compileMessage(answer).map((programs) => {
        const guest = engine.open();
        guests.push(guest);
        let frame;
        for (const program of programs) frame = guest.install(program);
        if (!frame) throw Error();
        return frame;
      });
      let label: string | undefined;
      const edited = new Set<string>();
      const range = createRangeReader(answer);
      let changed = false;
      for (const [j, assertion] of checks.entries()) {
        failure =
          'check ' + (j + 1) + ' (' + Object.keys(assertion)[0] + ') failed';
        const fields = items(frames);
        if ('render' in assertion) {
          if (!fields.some(({ field }) => field.tag === assertion.render))
            throw Error();
        } else if ('plain' in assertion) {
          if (frames.length || answer !== assertion.plain) throw Error();
        } else if ('metric' in assertion || 'duration' in assertion) {
          const name =
            'metric' in assertion ? assertion.metric : assertion.duration;
          const matches = fields.filter(
            ({ field }) => field.tag === 'metric' && field.label === name
          );
          if (matches.length !== 1) throw Error();
          const { text, detail } = matches[0].field;
          if (text === undefined) throw Error();
          if ('duration' in assertion) {
            if (!matchesControlDuration(text, assertion.seconds, detail))
              throw Error();
          } else if (text !== String(assertion.text)) throw Error();
        } else if ('controlValue' in assertion) {
          if (read(control(fields, assertion.controlValue)) !== assertion.value)
            throw Error();
        } else if ('control' in assertion) {
          label = assertion.control;
          control(fields, label);
          changed = false;
        } else if ('change' in assertion) {
          if (!label) throw Error();
          changed = change(frames, guests, { label, value: assertion.change });
          edited.add(label);
          edits++;
        } else if ('changed' in assertion) {
          if (!changed) throw Error();
        } else {
          // Continuity and defaults describe the opening frame only.
          if (!previous || edited.size) throw Error();
          if ('range' in assertion) {
            const prior = control(previous.fields, assertion.range);
            const current = control(fields, assertion.range);
            const before = previous.range(prior.block, prior.field);
            const after = range(current.block, current.field);
            if (!before || !after || !preservesControlRange(before, after))
              throw Error();
          } else if ('newControl' in assertion) {
            const { newControl: label, allowed } = assertion;
            if (matchingControls(previous.fields, label).length) throw Error();
            const value = read(control(fields, label));
            if (
              !scoreControlDefaults(
                [],
                [{ label, allowed }],
                [{ label, value }]
              ).defaults
            )
              throw Error();
          } else {
            const names =
              assertion.preserved === true
                ? [...previous.edited]
                : assertion.preserved;
            if (!names.length) throw Error();
            for (const name of names) {
              const before = control(previous.fields, name);
              const after = control(fields, name);
              if (read(before) !== read(after)) throw Error();
            }
          }
        }
      }
      // Later edits can reset related fields. Preserve what was visible at send.
      const finalFields = items(frames);
      for (const name of edited) read(control(finalFields, name));
      previous = { fields: finalFields, edited, range };
    } catch {
      throw Error('Answer UI turn ' + (i + 1) + ': ' + failure);
    } finally {
      for (const guest of guests) guest.dispose();
    }
  }
  return { turns: parsed.data.length, edits };
}
