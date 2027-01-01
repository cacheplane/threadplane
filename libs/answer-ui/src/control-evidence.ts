import { parse } from '@babel/parser';
import * as t from '@babel/types';
import { answerUiLimits } from '@threadplane/content/messages';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { createMarkdown } from '@threadplane/content/markdown';
import { answerUiBlocks } from '@threadplane/content/message-parts';
import type { ViewItem } from './api.js';
import { authoredControls, compileMessage } from './page-compiler.js';
import { acceptsInput, mergeUpdate, type Frame } from './protocol.js';
import { privateFrame } from './rendered-controls.js';
import { createRuntime } from './runtime.js';
import type { AuthoredControls } from './settings.js';
import { viewChange } from './view-input.js';
import { meterText } from './view/meter.js';
import { describePart } from './view/parts.js';

const name = z
  .string()
  .min(1)
  .max(48)
  .regex(/^[\p{L}\p{N}\p{Sc} +−/().,%°×÷·′″’'&:=→–?±≈≤≥_-]+$/u);
const state = z.strictObject({
  message: z
    .string()
    .min(1)
    .max(256)
    .regex(/\S/u)
    .regex(/^[^\p{Cc}\p{Cs}]+$/u),
  revision: z.string().length(64),
  block: z.int().nonnegative(),
  controls: z
    .array(
      z.strictObject({
        label: name,
        value: z.union([z.number(), name, z.boolean()]),
        saidSince: z.literal(0).optional(),
      })
    )
    .max(4),
});

export type ControlState = z.infer<typeof state>;
export type ControlEvidence = {
  controls: (
    | {
        label: string;
        kind: 'number';
        min: number;
        max: number;
        step: number;
        value: number;
      }
    | { label: string; kind: 'choice'; options: string[]; value: string }
    | { label: string; kind: 'toggle'; value: boolean }
  )[];
  outputs: { label: string; value: string }[];
  /** Other interactions can affect the result but have no receiver values. */
  otherInteractions?: true;
};

function control(
  item: ViewItem,
  authored: AuthoredControls
): ControlEvidence['controls'][number] | undefined {
  const { label, value, min, max, step = 1, options } = item;
  if (!label || !name.safeParse(label).success || item.disabled || !item.change)
    return;
  const spec = authored.get(label);
  if (
    item.tag === 'input' &&
    spec?.kind === 'number' &&
    (item.type === 'range' || item.type === 'number') &&
    min !== undefined &&
    max !== undefined &&
    min < max &&
    value !== undefined
  )
    return { label, kind: 'number', value, min, max, step };
  if (
    item.tag === 'input' &&
    item.type === 'checkbox' &&
    spec?.kind === 'toggle' &&
    typeof item.checked === 'boolean'
  )
    return { label, kind: 'toggle', value: item.checked };
  if (
    (item.tag === 'select' || item.tag === 'choice') &&
    spec?.kind === 'choice' &&
    options &&
    options.length <= 8 &&
    spec.options?.length === options.length &&
    options.every(
      (s, i) => name.safeParse(s).success && spec.options?.[i] === s
    ) &&
    value !== undefined &&
    options[value] !== undefined
  )
    return { label, kind: 'choice', value: options[value], options };
  return undefined;
}

// Only short measurements, hexadecimal colors and numeric arrays. Never copy
// narrative text, field display strings, HTML, source or a client-supplied result.
const units = new Set(
  (
    '% × ° °C °F K ms s min h hr sec second seconds minute minutes hour hours ' +
    'day days week weeks month months year years ' +
    'mm cm m km in ft yd mi m² cm² km² ft² m³ cm³ ft³ m/s cm/s km/h mph m/s² ' +
    'inches feet yards mile miles meters metres liters litres grams pounds ' +
    'mg g kg oz lb lbs mL L gal Hz kHz MHz GHz V A W kW Wh kWh J kJ N Pa kPa ' +
    'bit bits byte bytes B KB MB GB TB KiB MiB GiB px pt dpi ' +
    'unit units point points steps items rows columns cells pixels samples'
  )
    .toLowerCase()
    .split(' ')
);
function measurement(value: string) {
  if (
    /^(?:#[\da-f]{6}|\[(?:-?\d+(?:\.\d+)?(?:, ?-?\d+(?:\.\d+)?)*)?\])$/iu.test(
      value
    )
  )
    return true;
  const scalar =
    /^[+−-]?(\p{Sc})?((?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)(.*)$/u.exec(
      value
    );
  if (!scalar || !Number.isFinite(Number(scalar[2].replaceAll(',', ''))))
    return false;
  const [, currency, , suffix] = scalar;
  return (
    !suffix || (!currency && units.has(suffix.replace(/^ /, '').toLowerCase()))
  );
}

type ExpectedDisplay = { label: string; value: string };
type DisplayCheck = 'match' | 'output' | 'value';

function inspect(
  frame: Frame,
  authored: AuthoredControls,
  expected?: ExpectedDisplay
) {
  if (privateFrame(frame)) return;
  const controls: ControlEvidence['controls'] = [];
  const outputs: ControlEvidence['outputs'] = [];
  const locations = new Map<string, { node: number; item: number }>();
  // Exact fixture comparisons never add display text to provider evidence.
  // A second result is ambiguous even when only one passes the measurement filter.
  let display: DisplayCheck | undefined;
  function compare(label: unknown, matches: boolean) {
    if (!expected) return;
    if (display || label !== expected.label) display = 'output';
    else display = matches ? 'match' : 'value';
  }
  function add(label: unknown, value: unknown) {
    compare(label, value === expected?.value);
    project(label, value);
  }
  function project(label: unknown, value: unknown) {
    if (
      outputs.length < 6 &&
      typeof label === 'string' &&
      name.safeParse(label).success &&
      typeof value === 'string' &&
      value.length <= 48 &&
      measurement(value)
    )
      outputs.push({ label, value });
  }
  for (const [node, part] of frame.nodes.entries()) {
    if (part.type !== 'view') return;
    for (const [index, item] of part.items.entries()) {
      if (
        item.tag === 'input' ||
        item.tag === 'choice' ||
        item.tag === 'select'
      ) {
        const field = control(item, authored);
        if (!field || locations.has(field.label) || controls.length >= 4)
          return;
        if (
          field.kind === 'number' &&
          !acceptsInput(part, viewChange(index, field.value))
        )
          return;
        controls.push(field);
        locations.set(field.label, { node, item: index });
      } else if (item.tag === 'metric') add(item.label, item.text);
      else if (item.tag === 'meter') {
        if (item.kind === 'stack') {
          if (expected) display = 'output';
          continue;
        }
        if (expected) {
          // Override just the reading to compare the renderer's exact formatting
          // without parsing its prose or changing provider measurements.
          const shown = describePart(item);
          compare(
            item.label,
            shown !== undefined &&
              shown === describePart({ ...item, display: expected.value })
          );
        }
        if (item.value === undefined || item.display !== undefined) continue;
        // Preserve the renderer's precision. Provider measurements omit
        // thousands separators so one reading cannot look like a list.
        const shown = meterText(item.value, item.unit);
        project(item.label, shown.replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, ''));
      } else if (item.tag === 'facts') {
        for (const [label, value] of item.rows ?? []) add(label, value);
      }
    }
  }
  if (controls.length) return { controls, outputs, locations, display };
  return undefined;
}

const fieldTags = new Set(['input', 'select', 'choice']);

function otherInteractions(program: t.Program) {
  // Include conditional handlers, even if the current frame hides them.
  return t.traverseFast(program, (node) => {
    if (!t.isJSXOpeningElement(node) || !t.isJSXIdentifier(node.name)) return;
    const tag = node.name.name;
    if (['motion', 'balance', 'solid', 'slice', 'counterexample'].includes(tag))
      return t.traverseFast.stop;
    for (const attr of node.attributes) {
      if (!t.isJSXAttribute(attr) || !t.isJSXIdentifier(attr.name)) continue;
      const key = attr.name.name;
      if (/^on[A-Z]/.test(key) && !(fieldTags.has(tag) && key === 'onChange'))
        return t.traverseFast.stop;
    }
    return;
  });
}

// A snapshot cannot reproduce the path through a counter, effect or custom
// handler. Only project measurements when each state cell is the direct value
// of one visible control and its setter is that control's change handler.
function directProjection({ body }: t.Program, count: number) {
  const [component] = body;
  if (body.length !== 1 || !t.isFunctionDeclaration(component)) return false;
  const statements = component.body.body;
  const result = statements.at(-1);
  if (!t.isReturnStatement(result)) return false;
  const permitted = new Set<t.Identifier>();
  const restricted = new Set(['useState', 'useEffect', 'clock']);
  const setters = new Map<string, string>();
  const stringStates = new Set<string>();
  for (const statement of statements.slice(0, -1)) {
    if (t.isFunctionDeclaration(statement)) continue;
    if (
      !t.isVariableDeclaration(statement, { kind: 'const' }) ||
      statement.declarations.length !== 1
    )
      return false;
    const { id, init } = statement.declarations[0];
    if (t.isIdentifier(id)) continue;
    if (
      !t.isArrayPattern(id) ||
      !t.isCallExpression(init) ||
      !t.isIdentifier(init.callee, { name: 'useState' })
    )
      return false;
    const [value, setter] = id.elements;
    if (!t.isIdentifier(value) || !t.isIdentifier(setter)) return false;
    permitted.add(init.callee);
    permitted.add(setter);
    restricted.add(setter.name);
    setters.set(value.name, setter.name);
    if (t.isStringLiteral(init.arguments[0])) stringStates.add(value.name);
  }
  if (setters.size !== count) return false;
  // Only controls written in the component's own return scope can bind
  // state by name. A callback parameter could shadow the real state cell.
  const unsupported = t.traverseFast(result, (node) => {
    if (t.isFunction(node)) return t.traverseFast.skip;
    if (
      !t.isJSXOpeningElement(node) ||
      !t.isJSXIdentifier(node.name) ||
      !fieldTags.has(node.name.name)
    )
      return;
    const bindings = new Map<string, string>();
    for (const attr of node.attributes) {
      if (!t.isJSXAttribute(attr) || !t.isJSXIdentifier(attr.name))
        return t.traverseFast.stop;
      const key = attr.name.name;
      if (!['value', 'checked', 'onChange'].includes(key)) continue;
      const slot = key === 'onChange' ? 'setter' : 'state';
      if (
        bindings.has(slot) ||
        !t.isJSXExpressionContainer(attr.value) ||
        !t.isIdentifier(attr.value.expression)
      )
        return t.traverseFast.stop;
      bindings.set(slot, attr.value.expression.name);
      if (slot === 'setter') permitted.add(attr.value.expression);
    }
    const value = bindings.get('state');
    // A number may initially match a string option, then come back from
    // the change handler as a string with the same label.
    if (
      !value ||
      (node.name.name !== 'input' && !stringStates.has(value)) ||
      !setters.has(value) ||
      setters.get(value) !== bindings.get('setter')
    )
      return t.traverseFast.stop;
    setters.delete(value);
    return;
  });
  if (unsupported || setters.size) return false;
  // The restricted compiler already enforces deterministic guest operations.
  // Helpers and list callbacks may derive values but must never retain state,
  // run effects or access a setter, even indirectly through an alias.
  return !t.traverseFast(component.body, (node) => {
    if (
      t.isIdentifier(node) &&
      restricted.has(node.name) &&
      !permitted.has(node)
    )
      return t.traverseFast.stop;
    return;
  });
}

// With unknown edit history even a matching value can have a different range.
// For indirect bindings accept only literal bounds and increments.
function fixedBounds(program: t.Program, strict?: ControlEvidence['controls']) {
  let found = 0;
  const rejected = t.traverseFast(program, (node) => {
    // A condition can remove the control at an untested intermediate stop.
    if (strict && t.isJSXExpressionContainer(node)) return t.traverseFast.skip;
    if (
      !t.isJSXOpeningElement(node) ||
      !t.isJSXIdentifier(node.name) ||
      !fieldTags.has(node.name.name)
    )
      return;
    const bounds = new Map<string, number>();
    let label: string | undefined;
    for (const attr of node.attributes) {
      if (!t.isJSXAttribute(attr) || !t.isJSXIdentifier(attr.name))
        return t.traverseFast.stop;
      const key = attr.name.name;
      const value = t.isJSXExpressionContainer(attr.value)
        ? attr.value.expression
        : attr.value;
      if (key === 'label' && t.isStringLiteral(value)) label = value.value;
      if (
        strict &&
        key === 'disabled' &&
        !t.isBooleanLiteral(value, { value: false })
      )
        return t.traverseFast.stop;
      if (!['min', 'max', 'step'].includes(key)) continue;
      if (t.isNumericLiteral(value)) bounds.set(key, value.value);
      else if (
        t.isUnaryExpression(value, { operator: '-' }) &&
        t.isNumericLiteral(value.argument)
      )
        bounds.set(key, -value.argument.value);
      else return t.traverseFast.stop;
    }
    if (strict) {
      const field = strict.find((c) => c.label === label);
      // The renderer can widen an authored range to fit a seed outside it.
      if (
        field?.kind === 'number' &&
        (field.min !== bounds.get('min') ||
          field.max !== bounds.get('max') ||
          field.step !== (bounds.get('step') ?? 1))
      )
        return t.traverseFast.stop;
      if (field) found++;
    }
    return;
  });
  return !rejected && (!strict || found === strict.length);
}

type Reply = { id: string; content: string };
type Strict = { requireFixedControl: true };

function sourceBlocks(content: string, generation: string) {
  const markdown = createMarkdown({ generation, content, phase: 'complete' });
  try {
    const { root, document } = markdown.getSnapshot();
    return [...answerUiBlocks(document, root?.children ?? []).values()];
  } finally {
    markdown.dispose();
  }
}

/** Offline trajectory assertions use the same fixed, directly bound controls
 * as strict replay. Cache the syntax, never a reading that an edit can change. */
export function createRangeReader(content: string) {
  let parts: ReturnType<typeof sourceBlocks> | undefined;
  const parsed = new Map<
    number,
    { authored: AuthoredControls; syntax: t.Program }
  >();
  return (block: number, item: ViewItem) => {
    let source = parsed.get(block);
    if (!source) {
      parts ??= sourceBlocks(content, 'trajectory');
      const part = parts.find((part) => part.index === block);
      if (part?.phase !== 'complete') return;
      const authored = authoredControls(part.source);
      if (!authored) return;
      const syntax = parse(part.source, { plugins: ['jsx'] }).program;
      if (otherInteractions(syntax) || !directProjection(syntax, authored.size))
        return;
      source = { authored, syntax };
      parsed.set(block, source);
    }
    const field = control(item, source.authored);
    if (field && field.kind !== 'toggle' && fixedBounds(source.syntax, [field]))
      return field;
    return;
  };
}

async function createReplay() {
  const engine = await createRuntime();
  return (
    previous: Reply,
    verified: ControlState,
    options?: Strict,
    expected?: ExpectedDisplay
  ) => {
    const parsed = state.safeParse(verified);
    if (
      !parsed.success ||
      !previous ||
      typeof previous.content !== 'string' ||
      previous.content.length > answerUiLimits().messageUnits
    )
      return;
    const { message, block, revision, controls } = parsed.data;
    if (
      previous.id !== message ||
      createHash('sha256').update(previous.content).digest('hex') !==
        revision ||
      new Set(controls.map((c) => c.label)).size !== controls.length
    )
      return;
    const guest = engine.open();
    try {
      const [part, ...extra] = sourceBlocks(previous.content, message);
      if (extra.length || part?.index !== block || part.phase !== 'complete')
        return;
      const { source } = part;
      const authored = authoredControls(source);
      if (!authored) return;
      let frame: Frame | undefined;
      for (const program of compileMessage(previous.content)[block] ?? [])
        frame = guest.install(program);
      if (!frame || guest.clocks().length) return;
      let view = inspect(frame, authored, expected);
      if (
        !view ||
        (controls.length && controls.length !== view.controls.length)
      )
        return;
      const syntax = parse(source, { plugins: ['jsx'] }).program;
      const other = otherInteractions(syntax);
      const bound = !other && directProjection(syntax, authored.size);
      // The receiver reports display order, not edit order. A later control
      // can unlock a range. Retry only blocked, directly bound numeric inputs
      // after another edit succeeds. Never invent intermediate settings.
      let pending = controls;
      while (pending.length) {
        const blocked: typeof controls = [];
        for (const edit of pending) {
          const { label, value } = edit;
          const location = view.locations.get(label);
          const field = view.controls.find((c) => c.label === label);
          if (!location || !field || typeof field.value !== typeof value)
            return;
          if (field.value === value) continue;
          const next =
            typeof value === 'string' && field.kind === 'choice'
              ? field.options.indexOf(value)
              : value;
          if (
            typeof next === 'string' ||
            (field.kind === 'choice' && Number(next) < 0)
          )
            return;
          const input = viewChange(location.item, next);
          if (!acceptsInput(frame.nodes[location.node], input)) {
            if (
              !bound ||
              field.kind !== 'number' ||
              controls.length !== authored.size
            )
              return;
            blocked.push(edit);
            continue;
          }
          const update = guest.inputMessage(
            frame.revision,
            location.node,
            input
          );
          if ('type' in update || guest.clocks().length) return;
          frame = 'indices' in update ? mergeUpdate(frame, update) : update;
          view = inspect(frame, authored, expected);
          if (!view) return;
        }
        if (blocked.length === pending.length) return;
        pending = blocked;
      }
      if (
        controls.length &&
        (controls.length !== view.controls.length ||
          controls.some(
            (c) =>
              !view.controls.some(
                (v) => v.label === c.label && v.value === c.value
              )
          ))
      )
        return;
      const partial = authored.size !== view.controls.length || other;
      const direct = !partial && bound;
      if (options?.requireFixedControl) {
        if (!direct || !fixedBounds(syntax, view.controls)) return;
      } else if (!direct && !fixedBounds(syntax)) return;
      const evidence: ControlEvidence = {
        controls: view.controls,
        outputs: direct ? view.outputs : [],
        ...(partial && { otherInteractions: true }),
      };
      if (Buffer.byteLength(JSON.stringify(evidence)) > 1536) return;
      return { evidence, display: view.display };
    } catch {
      return;
    } finally {
      guest.dispose();
    }
  };
}

/** The host verifies the current previous assistant message,
 * branch and consent upstream. A revision match alone cannot establish them.
 * An empty list means the host confirmed an untouched block. For edits, provide
 * every current control once. Only simple direct calculators can contribute
 * replayed outputs. Unproven outputs are omitted even when inputs validate. */
export async function createControlEvidence() {
  const replay = await createReplay();
  return (previous: Reply, verified: ControlState, options?: Strict) =>
    replay(previous, verified, options)?.evidence;
}

/** Offline fixtures only. Compare the final display after a strict replay.
 * No display strings or unfiltered measurements leave the checker. */
export async function createControlDisplayCheck() {
  const replay = await createReplay();
  return (
    previous: Reply,
    verified: ControlState,
    expected: ExpectedDisplay
  ) => {
    const result = replay(
      previous,
      verified,
      { requireFixedControl: true },
      expected
    );
    if (!result) return;
    const display: DisplayCheck = result.display ?? 'output';
    return { controls: result.evidence.controls, display };
  };
}
