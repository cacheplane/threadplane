import { parse } from '@babel/parser';
import type {
  ArrowFunctionExpression,
  FunctionDeclaration,
  Node,
} from '@babel/types';
import { createMarkdown } from '@threadplane/content/markdown';
import { answerUiLimits } from '@threadplane/content/messages';
import {
  answerUiBlocks,
  type AnswerUiBlockPart,
} from '@threadplane/content/message-parts';
import { refuseRegion } from './block-lines';
import { createCompiler } from './compiler';
import { doesNothing } from './jsx-element';
import { publicProgram } from './protocol';
import { notState } from './state-rule';
import type { Program } from './language.js';
import { profile, repairPrompt } from '../server/profile';

/** What is wrong with one interactive block of a message. */
export interface BlockDiagnostic {
  /** Ordinal among the interactive blocks of the message, from 0. */
  readonly index: number;
  /**
   * The line of the block's program, from 1. After a failed first run, the
   * line by which the child that failed was complete.
   */
  readonly line: number;
  readonly message: string;
}
/** What `checkMessage` found. The message is sound when `diagnostics` is empty. */
export interface MessageCheck {
  readonly blocks: number;
  readonly diagnostics: readonly BlockDiagnostic[];
  /**
   * Controls that do nothing, in blocks that are shown all the same. Not a
   * reason to throw the message away. Left out when there are none.
   */
  readonly warnings?: readonly BlockDiagnostic[];
}
/**
 * Where a block's first frame can be tried. This entry also loads in browsers
 * and holds no engine, so the `answer-ui` command passes its own.
 */
export interface GuestEngine {
  open(): { install(program: Program): unknown; dispose(): void };
}
/** One model request for the first block of a message that needs it. */
export interface CorrectionRequest {
  /** The system instructions. */
  readonly instructions: string;
  readonly input: string;
}

function blocksOf(content: string): AnswerUiBlockPart[] {
  const markdown = createMarkdown({
    generation: 'message',
    phase: 'complete',
    content,
  });
  const { root, document } = markdown.getSnapshot();
  markdown.dispose();
  return [...answerUiBlocks(document, root?.children ?? []).values()];
}

type Refusal = Omit<BlockDiagnostic, 'index'>;

function refusal(source: string, engine?: GuestEngine): Refusal | undefined {
  const lines = source.split('\n');
  const children: { program: Program; line: number }[] = [];
  let line = 0;
  try {
    const compiler = createCompiler(
      // Where the child ends, and not how far the text had been read: the
      // compiler tries fewer lines on a busy machine.
      (program, _, end = line) =>
        children.push({ program: publicProgram(program), line: end }),
      'live',
      'expanded',
      answerUiLimits().messageUnits
    );
    compiler.push(':::jsx\n');
    let begun = false;
    for (const text of lines) {
      line++;
      if (!begun) refuseRegion(text);
      begun ||= !!text.trim();
      compiler.push(text + '\n');
    }
    compiler.push(':::\n');
    compiler.finish();
  } catch (error) {
    const { message, loc } = error as Error & { loc?: { line: number } };
    // The compiler stops at a complete element, often after the mistake.
    const at = Number(
      / at line (\d+)$/.exec(message)?.[1] ?? loc?.line ?? line
    );
    return {
      line: Math.min(at, lines.length),
      message: message.replace(/ at line \d+$|\s*\(\d+:\d+\)$/, ''),
    };
  }
  const guest = engine?.open();
  let ran = 0;
  try {
    for (const { program } of children) {
      guest?.install(program);
      ran++;
    }
    return undefined;
  } catch (error) {
    const reason = why(error);
    if (!reason) return undefined;
    return {
      line: Math.min(children[ran].line, lines.length),
      // The first child is installed with the state and calculations.
      message: `Failed when it first ran, at ${
        ran ? 'child ' + (ran + 1) : 'or before child 1'
      } of the stack: ${reason}`,
    };
  } finally {
    guest?.dispose();
  }
}

/** Undefined for a stop for time: a busy server is no mistake of the model. */
function why(error: unknown): string | undefined {
  const { message, cause, issues } = error as Error & {
    issues?: { path: PropertyKey[]; message: string }[];
  };
  if (message.includes('deadline exceeded')) return undefined;
  if (message.includes('work limit exceeded')) return 'it does too much work';
  // Every field the model named carries a dollar sign in the guest.
  if (!issues?.length) return String(cause || message).replace("'$", "'");
  // What the host refuses to draw. The path ends in the prop, or its entry.
  const [{ path, message: rule }] = issues;
  const prop = path.join('.').replace(/^nodes?(\.0)?\.items(\.\d+)?\.?/, '');
  return prop ? `${prop}: ${rule}` : rule;
}

interface Idle extends Refusal {
  readonly label?: string;
}
type Maybe = Node | null | undefined;
const inside = (root: Node) => {
  const all = [root];
  for (const n of all)
    all.push(
      ...Object.values(n)
        .flat()
        .filter((x): x is Node => typeof x?.type === 'string')
    );
  return all;
};
const namesIn = (...nodes: Maybe[]) =>
  nodes.flatMap((node) =>
    (node ? inside(node) : []).flatMap((n) =>
      n.type === 'Identifier' ? n.name : []
    )
  );
const isFunction = (
  n: Maybe
): n is ArrowFunctionExpression | FunctionDeclaration =>
  n?.type === 'ArrowFunctionExpression' || n?.type === 'FunctionDeclaration';

/** A single value as its source, or undefined for anything that is worked out. */
function literal(n: Maybe): string | undefined {
  switch (n?.type) {
    case 'NullLiteral':
      return 'null';
    case 'StringLiteral':
    case 'NumericLiteral':
    case 'BooleanLiteral':
      return JSON.stringify(n.value);
    case 'UnaryExpression': {
      const value = n.operator === '-' ? literal(n.argument) : undefined;
      return value && '-' + value;
    }
  }
  return undefined;
}

/** What the names of a program stand for. */
function meanings(all: Node[]) {
  // One name can have several meanings. Null is one that is not known here.
  const made = new Map<string, Maybe[]>();
  const define = (names: string[], node: Maybe) => {
    for (const name of names)
      made.set(name, [...(made.get(name) ?? []), node]);
  };
  const used = namesIn(all[0]);
  const declared = new Set<string>();
  const lists = new Map<Node, Node[]>();
  // Setters that only ever give a state the value it starts with.
  const repeats = new Map<string, string>();
  for (const n of all) {
    if (n.type === 'CallExpression')
      for (const x of n.arguments)
        lists.set(x, [n.callee, ...n.arguments.filter((y) => y !== x)]);
    // `list[i] = x`, `list[i]++` and `list.push(x)`, maybe under a condition.
    const to =
      n.type === 'AssignmentExpression'
        ? n.left
        : n.type === 'UpdateExpression'
        ? n.argument
        : n.type === 'CallExpression' && namesIn(n.callee).at(-1) === 'push'
        ? n.callee
        : undefined;
    if (to?.type === 'MemberExpression') define(namesIn(to.object), null);
    if (n.type === 'VariableDeclarator') {
      const names = namesIn(n.id);
      const [, set] = names;
      const seed =
        n.init?.type === 'CallExpression' && literal(n.init.arguments[0]);
      const same = all.filter(
        (x) =>
          seed &&
          x.type === 'CallExpression' &&
          x.callee.type === 'Identifier' &&
          x.callee.name === set &&
          literal(x.arguments[0]) === seed
      ).length;
      const kept =
        n.id.type === 'ArrayPattern' &&
        namesIn(n.init)[0] === 'useState' &&
        // Nothing sets this state, or nothing to another value.
        used.filter((name) => name === set).length < 2 + same;
      if (kept && same) repeats.set(set, names[0]);
      define(names, n.id.type === 'Identifier' || kept ? n.init : null);
      for (const name of names) declared.add(name);
    }
    if (n.type === 'FunctionDeclaration') define(namesIn(n.id), n);
    // `list.map(x => ...)` and `Array.from(list, x => ...)` give what is in
    // the list.
    if (isFunction(n))
      for (const from of lists.get(n) ?? [null])
        define(namesIn(...n.params), from);
  }
  const known = new Map<string, boolean>();
  /** Whether a value is the same whatever the person does. If in doubt, no. */
  function fixed(node: Maybe): boolean {
    if (!node) return false;
    const own = inside(node).flatMap((n) =>
      isFunction(n) ? namesIn(...n.params) : []
    );
    return namesIn(node).every((name) => {
      // `list.filter(n => n > 5).length + n` has a second n.
      if (own.includes(name) && !declared.has(name)) return true;
      if (!known.has(name)) {
        // Until it is known, for a function that calls itself.
        known.set(name, false);
        known.set(name, (made.get(name) ?? []).every(fixed));
      }
      return known.get(name);
    });
  }
  /** The states that a handler sets, when it does no more than set them again. */
  function again(n: Node): string[] {
    if (!isFunction(n)) return [];
    const steps = n.body.type === 'BlockStatement' ? n.body.body : [n.body];
    const states = steps.map((step) => {
      const x = step.type === 'ExpressionStatement' ? step.expression : step;
      return x.type === 'CallExpression' && x.callee.type === 'Identifier'
        ? repeats.get(x.callee.name)
        : undefined;
    });
    return states.every((x) => x !== undefined) ? states : [];
  }
  return { made, fixed, again };
}

const handlers: Record<string, string[]> = {
  input: ['onChange'],
  select: ['onChange'],
  choice: ['onChange'],
  button: ['onPress'],
  box: ['onPress'],
  // With both it has only the first.
  chart: ['onChange', 'onMark'],
  circle: ['onDrag'],
  rect: ['onDrag'],
  tokens: ['onMark'],
  sequence: ['onMark'],
  frames: ['onMark'],
  timeline: ['onMark'],
  numberline: ['onMark'],
  graph: ['onPress'],
  // A list to tick, or one with a current step.
  steps: ['onChange', 'onMark'],
  plot: ['onDrag', 'onMark'],
  map: ['onMove'],
  cells: ['onPress'],
  compass: ['onChange'],
  vectors: ['onChange'],
  runway: ['onMark'],
  player: ['onChange'],
};
/** The props that show what a handler sets. */
const shown: Record<string, string[]> = {
  // A compass shows it as its needles, arrows as themselves, and a player as its step.
  onChange: ['value', 'checked', 'values', 'series', 'needles', 'arrows', 'step'],
  // A graph shows what was pressed as its mark, and so do cells.
  onPress: ['pressed', 'mark'],
  onMark: ['mark'],
  // A plot has its handle, and `x` and `y` are the names of its axes.
  onDrag: ['cx', 'cy', 'x', 'y', 'handle'],
  // A map shows where its aircraft is among its places.
  onMove: ['places'],
};
/** What is wrong with a control that ignores the person, if anything is. */
function idleness(
  tag: string,
  props: Map<string, Maybe>,
  { made, fixed, again }: ReturnType<typeof meanings>
): string | undefined {
  const off = props.get('disabled');
  if (props.has('disabled') && !(off?.type === 'BooleanLiteral' && !off.value))
    return undefined;
  const always = (handler: string, test: (n: Node) => boolean) => {
    const n = props.get(handler);
    const all = n?.type === 'Identifier' ? made.get(n.name) : [n];
    return !!all?.every((x) => !!x && test(x));
  };
  // The compiler leaves out an empty one that the tag can do without.
  const given = handlers[tag].filter((name) => props.has(name));
  const name = given.find((x) => !always(x, doesNothing)) ?? given[0];
  if (!name) return undefined;
  // A shape that cannot be dragged can still be pressed.
  if (
    name === 'onDrag' &&
    always(name, doesNothing) &&
    ['onPress', 'onPointer', 'onKey'].some(
      (x) => props.has(x) && !always(x, doesNothing)
    )
  )
    return undefined;
  const still = shown[name].every(
    (key) => !props.has(key) || fixed(props.get(key))
  );
  if (always(name, doesNothing))
    return still
      ? `does nothing, because its ${name} is empty. Read what it shows from useState and set that in the handler, or ${
          /^(input|select|choice|button)$/.test(tag)
            ? 'show it as text without a control'
            : `leave out ${name} and any words about using it`
        }`
      : undefined;
  if (name === 'onMark' && still)
    return 'has a mark that never moves, because its value is fixed. Read mark from useState and set that in onMark';
  const ignores = (n: Node) =>
    isFunction(n) &&
    !namesIn(...n.params).some((x) => namesIn(n.body).includes(x));
  if (name === 'onDrag' && always(name, ignores))
    return 'does not go where it is dragged, because its onDrag does not use the place it is given. Set the state it is drawn from to that place';
  let states: string[] = [];
  if (still && always(name, (n) => !!(states = again(n)).length))
    return `does nothing, because its ${name} gives ${states.join(
      ' and '
    )} the value it starts with, and nothing ever gives it another. Set it to what the words of the ${tag} say, or leave out the ${tag} and any words about using it`;
  return undefined;
}
/**
 * Controls of a sound block that a person can move and that then change
 * nothing: a fixed value and an empty handler, where the model meant state.
 * Each costs a model request, so one that may have a purpose is not named:
 * one that is switched off, or that shows what other controls set.
 */
function idleControls(source: string): Idle[] {
  let all: Node[];
  try {
    all = inside(
      parse(source, { sourceType: 'module', plugins: ['jsx'] }).program
    );
  } catch {
    // The compiler mends some slips that the parser does not.
    return [];
  }
  const names = meanings(all);
  return all.flatMap((n) => {
    if (n.type !== 'JSXOpeningElement' || n.name.type !== 'JSXIdentifier')
      return [];
    const tag = n.name.name;
    if (!Object.hasOwn(handlers, tag)) return [];
    const props = new Map<string, Maybe>();
    for (const a of n.attributes)
      if (a.type === 'JSXAttribute' && a.name.type === 'JSXIdentifier')
        props.set(
          a.name.name,
          a.value?.type === 'JSXExpressionContainer'
            ? a.value.expression
            : a.value
        );
    const wrong = idleness(tag, props, names);
    if (!wrong) return [];
    // The tag with its words, as `outline` reads it.
    const [text] = source.slice((n.start ?? 0) + 1).split(/<(?=[a-z])/i, 1);
    const [label] = named([text]);
    return [
      {
        label,
        line: n.loc?.start.line ?? 1,
        message: `The ${tag}${label ? ` "${label.trim()}"` : ''} ${wrong}`,
      },
    ];
  });
}

function diagnose(
  part: AnswerUiBlockPart,
  content: string,
  engine?: GuestEngine
) {
  if (part.phase === 'complete') return refusal(part.source, engine);
  if (part.reason === 'unclosed')
    return {
      line: part.source.split('\n').length,
      message: 'Unclosed interactive region',
    };
  return {
    line: 1,
    message:
      content.length > answerUiLimits().messageUnits
        ? 'Message too large'
        : 'Too many interactive regions',
  };
}

/**
 * Compile every interactive block of a finished message and say what is
 * wrong with each one that fails. Unlike `compileMessage` it does not stop at
 * the first, and a sound block is not blamed for its neighbour. With an
 * `engine` a block that compiles is also run up to its first frame.
 */
export function checkMessage(
  content: string,
  engine?: GuestEngine
): MessageCheck {
  const parts = blocksOf(content);
  const warnings: BlockDiagnostic[] = [];
  const diagnostics = parts.flatMap((part) => {
    const { index } = part;
    const found = diagnose(part, content, engine);
    if (found) return [{ index, ...found }];
    for (const { line, message } of idleControls(part.source))
      warnings.push({ index, line, message });
    return [];
  });
  return {
    blocks: parts.length,
    diagnostics,
    ...(warnings.length ? { warnings } : {}),
  };
}

// A block cut short, or over a limit, needs more than a small correction.
function firstWrong(
  parts: readonly AnswerUiBlockPart[],
  engine?: GuestEngine
): { part: AnswerUiBlockPart; found: Refusal[]; idle: Idle[] } | undefined {
  const whole = parts.filter((part) => part.phase === 'complete' && part.source);
  for (const part of whole) {
    const found = refusal(part.source, engine);
    if (found) return { part, found: [found], idle: [] };
  }
  for (const part of whole) {
    const idle = idleControls(part.source);
    if (idle.length) return { part, found: idle, idle };
  }
  return undefined;
}

/**
 * The request that asks a model for the smallest correction of the first
 * block that `checkMessage` refuses, or else of the first it warns about.
 * Undefined when no block needs one. It holds that block alone, not the rest
 * of the message. Hand the answer to `applyCorrection`, with the same
 * `engine`.
 */
export function correctionRequest(
  content: string,
  engine?: GuestEngine
): CorrectionRequest | undefined {
  const wrong = firstWrong(blocksOf(content), engine);
  if (!wrong) return undefined;
  const { part, found, idle } = wrong;
  return {
    instructions: profile,
    input: repairPrompt(
      (idle.length
        ? 'Each control named below does nothing, so the person who asked for it cannot use it. Change only that,'
        : 'The program below was refused, so the person who asked for it cannot use it. Change only what was refused,') +
        ' and the same mistake wherever else it appears. Copy every other line exactly.',
      part.source,
      found.map(({ line, message }) => `Line ${line}: ${message}`).join('\n')
    ),
  };
}

const named = (tags: readonly string[]) =>
  tags.flatMap((tag) => {
    const label =
      /\slabel=\{?(["'])([^=<>{}\n]{1,120}?)\1/.exec(tag) ??
      /()>([^<>{}\n]{1,120})<\/button>/.exec(tag);
    return label ? [label[2]] : [];
  });

/**
 * What a person would miss from a program, read from its text because a
 * refused one may not parse.
 */
function outline(source: string) {
  const tags = source.split(/<(?=[a-z])/i);
  const form = (tag: string) => /^(input|select|choice|button)\b/.test(tag);
  const drag = (tag: string) => /\sonDrag=/.test(tag);
  // Only a shape takes onDrag. On another tag it is something to drag, but
  // the shape it belongs on can be a control already.
  const astray = (tag: string) =>
    drag(tag) && !form(tag) && !/^(rect|circle|plot|map|vectors|runway)\b/.test(tag);
  const controls = tags.filter(
    (tag) => form(tag) || (/\son[A-Z]\w*=/.test(tag) && !astray(tag))
  );
  // A slider, a shape, a drawing that follows the pointer, a chart's bars.
  const drags = tags.filter((tag) =>
    form(tag)
      ? /\stype=\{?["']range\b/.test(tag)
      : drag(tag) ||
        (/\sonPointer=/.test(tag) && !/\sonPress=/.test(tag)) ||
        (/^chart\b/.test(tag) && /\son(Change|Mark)=/.test(tag))
  );
  const written = tags.filter((tag) => /^input\b.*\stype=\{?["']text\b/s.test(tag));
  const entered = tags.filter((tag) => /\sonEnter=/.test(tag));
  return {
    counts: [
      tags.filter(form).length,
      controls.length,
      drags.length,
      written.length,
      entered.length,
    ],
    labels: named(controls),
    astray: named(tags.filter(astray)),
    all: named(tags),
    // A pair and what it is set to, or a hook whose pair has the mistake.
    states:
      source.match(/\[\s*\w+\s*,\s*\w+(?:\s*\])?\s*=\s*[\w.]+|\buseState\(/g)
        ?.length ?? 0,
  };
}

/**
 * Whether `after` is the same program with few lines changed. Each of the
 * `idle` controls may get a state or become text. A state that held an object
 * may become `several`.
 */
function smallChange(
  before: string,
  after: string,
  idle: Idle[],
  several: boolean
): boolean {
  const old = outline(before);
  const now = outline(after);
  for (const { label } of idle) {
    const at = label === undefined ? -1 : old.labels.indexOf(label);
    if (at >= 0) old.labels.splice(at, 1);
  }
  if (
    old.counts.some((count, kind) => now.counts[kind] < count - idle.length) ||
    now.states < old.states ||
    (now.states > old.states + idle.length && !several) ||
    !old.astray.every((label) => now.all.includes(label)) ||
    !old.labels.every((label) => {
      const at = now.labels.indexOf(label);
      return at >= 0 && now.labels.splice(at, 1);
    })
  )
    return false;
  const lines = before.split('\n');
  const left = new Map<string, number>();
  const count = (text: string[], by: number) => {
    for (const line of text.map((x) => x.trim()).filter(Boolean))
      left.set(line, (left.get(line) ?? 0) + by);
  };
  count(lines, 1);
  count(after.split('\n'), -1);
  let removed = 0;
  let added = 0;
  for (const n of left.values()) {
    if (n > 0) removed += n;
    else added -= n;
  }
  // A control that gets a state changes its own line and adds one. So does
  // each state that comes out of another.
  const more = several ? Math.max(0, now.states - old.states) : 0;
  return (
    Math.max(removed, added) <=
    Math.max(2, 2 * idle.length, lines.length / 5) + more
  );
}

/**
 * The message with the block of `correctionRequest` replaced by the program a
 * model returned, and every other character as it was. Undefined when that
 * program is refused too, still has a control that does nothing when it was
 * asked about those, is more than a small correction (a control, a label, a
 * state or something to drag is gone, or many lines changed), or would change
 * anything else about the message: keep the original then.
 */
export function applyCorrection(
  content: string,
  reply: string,
  engine?: GuestEngine
): string | undefined {
  const parts = blocksOf(content);
  const wrong = firstWrong(parts, engine);
  // Models fence a file even when they are asked not to.
  const source = reply.trim().replace(/^```[^\n]*\n([^]*)\n```$/, '$1');
  const several = wrong?.found.some(({ message }) =>
    Object.values(notState).some((rule) => message.endsWith(rule))
  );
  if (
    !wrong ||
    !smallChange(wrong.part.source, source, wrong.idle, !!several) ||
    refusal(source, engine) ||
    (wrong.idle.length && idleControls(source).length)
  )
    return undefined;
  const old = wrong.part;
  // The same text can also be quoted in the prose, so the result is read
  // again: only this block may differ. A few tries bound the work.
  let at = -1;
  for (let tries = 0; tries < 8; tries++) {
    at = content.indexOf('\n' + old.source + '\n', at + 1);
    if (at < 0) return undefined;
    const next =
      content.slice(0, at + 1) +
      source +
      content.slice(at + 1 + old.source.length);
    const after = blocksOf(next);
    if (
      after.length === parts.length &&
      after.every(
        (part, index) =>
          part.position === parts[index].position &&
          part.phase === parts[index].phase &&
          part.source ===
            (index === old.index ? source : parts[index].source)
      )
    )
      return next;
  }
  return undefined;
}
