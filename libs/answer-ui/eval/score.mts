/**
 * Score saved answers by properties every interactive answer should have,
 * whatever was asked. Nothing here knows a question or its answer.
 * It also compares the figures in the words with what the example opens with,
 * and a second reply with the first: see agreement.ts.
 *
 *   npx tsx eval/score.mts <answers.json> [--quiet]
 *
 * ENGINE points at another checkout of this project to score the same
 * answers with its compiler and runtime. --quiet prints totals only. Any
 * run containing a held question always uses this mode.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import type { Answer } from './generate.mts';
import { isHeld, loadMatrix } from './matrix.mts';
import { blocksOf } from './reply';
import { controlOutput } from './control-output';
import { deferredTextResults, type Change } from './deferred-text';
import { localReader } from './local-probes';
import { localFields } from '../src/parts/local';
import { brokenText, reviewText, type Observe } from './text-review';
import { middle, reached, summarize } from './timing';
import { boxIn, groupsOf, wordsBox } from '../src/view/group';
import { arcPoints, pathPoints } from '../src/view/path';
import { drawingOf, keyPlaces, reach, travel } from '../src/view/travel';
import {
  compareWords,
  figuresIn,
  repeatedLines,
  repetition,
  restated,
  shownFigures,
  withoutPrograms,
  type Figure,
  type Judged,
  type Shown,
} from './agreement';

const [, , file, ...flags] = process.argv;
const root = process.env['ENGINE'] ?? resolve(import.meta.dirname, '..');
const load = (path: string) => import(pathToFileURL(resolve(root, path)).href);
const { createCompiler } = await load('src/compiler.ts');
const { createRuntime } = await load('src/runtime.ts');
const { mergeUpdate } = await load('src/protocol.ts');
const codes = await load('src/view/codes.ts');
// An older ENGINE may have no renderer registry. Never borrow a missing
// part from this checkout when comparing another compiler and runtime.
const renderers = existsSync(resolve(root, 'src/view/parts.ts'))
  ? (await load('src/view/parts.ts')).tagParts ?? {}
  : {};
const engine = await createRuntime();

const STEPS = 80;
/* eslint-disable @typescript-eslint/no-explicit-any -- frames of either engine */
type Item = any;
type Frame = { revision: number; nodes: any[] };

// Repeatable, so two engines are given the same person.
function random(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

// What people type, whatever was asked: nothing, a few words, too much, other
// scripts, marks that join up, and what looks like code or like a number.
const typed = [
  '',
  ' ',
  'a',
  'Maple',
  'two words',
  'milk, bread, 2 eggs',
  '42',
  '-3.5',
  'x'.repeat(1024),
  '東京',
  'Ünïcödé',
  'مرحبا',
  '👩‍👩‍👧 e\u0301',
  '"><b>{x}</b>',
  '__proto__',
];
/** As the page does it: never more than the field takes, nor half a letter. */
const fit = (text: string, most = 1024) =>
  text.length > most
    ? text.slice(0, most).replace(/[\ud800-\udbff]$/, '')
    : text;

/** The tags that each draw one thing by themselves, and take their own inputs. */
const partTags = [
  'code',
  'tokens',
  'plot',
  'graph',
  'sequence',
  'meter',
  'timeline',
  'formula',
  'steps',
  'map',
  'cells',
  'compass',
  'vectors',
  'runway',
  'player',
  'numberline',
  'strip',
  'distribution',
  ...Object.keys(localFields),
];
const isPart = (p: Item) => partTags.includes(p?.tag);

type Edit = {
  node: number;
  item: number;
  name: string;
  code: number | { item: number; text?: string; enter?: true };
  goal?: readonly [number, number];
};
/** Everything a person could do to this frame, one random value each. */
function edits(frame: Frame, next: () => number): Edit[] {
  const list: Edit[] = [];
  frame.nodes.forEach((node, n) => {
    if (node.type !== 'view') return;
    let svg: Item;
    node.items.forEach((p: Item, i: number) => {
      if (p.tag === 'svg') svg = p;
      if (p.disabled) return;
      const add = (code: Edit['code'], goal?: readonly [number, number]) =>
        list.push({
          node: n,
          item: i,
          name: p.label ?? p.text ?? p.tag,
          code,
          goal,
        });
      if (isPart(p)) {
        // Any part, message, step, node or place of it.
        const any = (count: number) => Math.floor(next() * count);
        if (p.tag === 'tokens' && p.scrub) {
          const live = p.parts.flatMap((part: string[], at: number) => (part[1] ? [at] : []));
          if (live.length) add(codes.viewMark(i, live[any(live.length)]));
        }
        if (p.tag === 'sequence' && p.scrub) add(codes.viewMark(i, any(p.messages.length)));
        if (p.tag === 'steps' && p.change) {
          const at = any(p.items.length);
          add(codes.viewChart(i, at, p.done?.[at] ? 0 : 1));
        } else if (p.tag === 'steps' && p.scrub) add(codes.viewMark(i, any(p.items.length)));
        if (p.tag === 'graph' && p.press) add(codes.viewMark(i, any(p.nodes.length)));
        if ((p.tag === 'timeline' || p.tag === 'numberline') && p.scrub)
          add(codes.viewMark(i, any(codes.stepCount(p.min, p.max, p.step) + 1)));
        if (p.tag === 'plot' && p.scrub) add(codes.viewMark(i, any(p.slide[2] + 1)));
        if (p.tag === 'plot' && p.drag)
          add(codes.viewHandle(i, any(p.grid[2] + 1), any(p.grid[5] + 1)));
        // The aircraft of a map goes to any bearing, as far out as the map is wide.
        if (p.tag === 'map' && p.drag) {
          const far = Math.max(1, ...(p.places ?? []).map(([, x, y]: number[]) => Math.hypot(x, y)));
          add(codes.viewHandle(i, any(360), Math.min(9999, any(Math.ceil((2 * far) / p.step) + 1))));
        }
        if (p.tag === 'cells' && p.press)
          add(codes.viewMark(i, any(p.rows.reduce((sum: number, row: [string, unknown[]]) => sum + row[1].length, 0))));
        // A needle to any step of the turn, and a head to any step and up to twice as far out.
        if (p.tag === 'compass' && p.change) add(codes.viewMark(i, any(codes.turnSteps(p.step))));
        if (p.tag === 'vectors' && p.drag)
          add(
            codes.viewHandle(
              i,
              any(codes.turnSteps(p.step)),
              1 + any(Math.min(9999, Math.max(1, Math.round((2 * p.arrows[0][2]) / p.lengthStep))))
            )
          );
        // The aircraft to any step of the runway: either end, or between them.
        if (p.tag === 'runway' && p.scrub) {
          const last = codes.stepCount(0, p.length + (p.stopway ?? 0), p.step, p.from ? p.displaced ?? 0 : 0);
          const roll = next();
          add(codes.viewMark(i, roll < 0.2 ? 0 : roll < 0.4 ? last : any(last + 1)));
        }
        if (p.tag === 'player') add(codes.viewMark(i, any(p.count)));
        return;
      }
      if (p.press) add(i + 1);
      if (p.type === 'text') {
        // Half the time a word this very answer shows somewhere.
        const words = texts(frame).filter((t) => typeof t === 'string' && t);
        const from = next() < 0.5 && words.length ? words : typed;
        const text = fit(from[Math.floor(next() * from.length)], p.maxLength);
        if (text !== p.text) add({ item: i, text: text.replace(/[\r\n]/g, ' ') });
      }
      if (p.enter) add({ item: i, enter: true });
      if (p.type === 'checkbox') add(codes.viewChange(i, !p.checked));
      if (p.tag === 'select' || p.tag === 'choice')
        add(codes.viewChange(i, Math.floor(next() * p.options.length)));
      if ((p.type === 'range' || p.type === 'number') && p.max > p.min) {
        const step = p.step ?? 1;
        const last = Math.floor((p.max - p.min) / step + 1e-9);
        const roll = next();
        const at =
          roll < 0.2 ? 0 : roll < 0.4 ? last : Math.floor(next() * (last + 1));
        add(codes.viewChange(i, Number((p.min + at * step).toFixed(6))));
      }
      // A time of day: either end of what it allows, or any minute between.
      if (p.type === 'time') {
        const roll = next();
        add(
          codes.viewChange(
            i,
            roll < 0.2
              ? p.min
              : roll < 0.4
              ? p.max
              : p.min + Math.floor(next() * (p.max - p.min + 1))
          )
        );
      }
      // A press on any row of a table.
      if (p.tag === 'table' && p.scrub && p.rows.length)
        add(codes.viewChart(i, 0, Math.floor(next() * p.rows.length)));
      if (p.tag === 'chart' && p.change) {
        const at = Math.floor(next() * p.labels.length);
        const last = Math.floor((p.max - p.min) / p.step + 1e-9);
        add(
          codes.viewChart(
            i,
            at,
            Number(
              (p.min + Math.floor(next() * (last + 1)) * p.step).toFixed(3)
            )
          )
        );
      }
      if (p.drag) {
        const point = [
          Math.floor(next() * svg.width),
          Math.floor(next() * svg.height),
        ] as const;
        add(
          codes.viewPointer(i, 'move', ...point),
          reach(travel(p, svg), point)
        );
        add(
          codes.viewKey(
            i,
            ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'][
              Math.floor(next() * 4)
            ]
          )
        );
      }
      if (p.keyboard)
        add(codes.viewKey(i, codes.viewKeys[Math.floor(next() * 7)]));
      if (p.pointer)
        add(
          codes.viewPointer(
            i,
            'down',
            Math.floor(next() * svg.width),
            Math.floor(next() * svg.height)
          )
        );
    });
  });
  return list;
}

const parts = [
  'range',
  'number',
  'time',
  'text',
  'enter',
  'checkbox',
  'select',
  'choice',
  'button',
  'svg',
  'sector',
  'g',
  'path',
  'arc',
  'arrow',
  'drag',
  'pointer',
  'keyboard',
  'chart',
  'chart values',
  'chart total',
  'table',
  'table marks',
  'table tones',
  'table rows to press',
  'metric',
  'metric tone',
  'metric detail',
  'note',
  'badge',
  'facts',
  'details',
  'clock',
  ...partTags,
  'tokens to mark',
  'plot mark',
  'plot handle',
  'graph to press',
  'sequence to step',
  'timeline mark',
  'steps to tick',
  'steps to step',
  'map aircraft',
  'cells to press',
  'compass needle',
  'vectors head',
  'runway aircraft',
  'player to play',
];
function used(frame: Frame, clocks: number) {
  const has = new Set<string>();
  for (const node of frame.nodes)
    for (const p of node.items ?? [])
      for (const part of [
        p.tag === 'text' ? '' : p.tag === 'input' ? p.type : p.tag,
        p.enter && 'enter',
        p.pointer && 'pointer',
        p.keyboard && 'keyboard',
        p.drag && !isPart(p) && 'drag',
        p.tag === 'tokens' && p.scrub && 'tokens to mark',
        p.tag === 'plot' && p.scrub && 'plot mark',
        p.tag === 'plot' && p.drag && 'plot handle',
        p.tag === 'graph' && p.press && 'graph to press',
        p.tag === 'sequence' && p.scrub && 'sequence to step',
        p.tag === 'timeline' && p.scrub && 'timeline mark',
        p.tag === 'steps' && p.change && 'steps to tick',
        p.tag === 'steps' && p.scrub && 'steps to step',
        p.tag === 'map' && p.drag && 'map aircraft',
        p.tag === 'cells' && p.press && 'cells to press',
        p.tag === 'compass' && p.change && 'compass needle',
        p.tag === 'vectors' && p.drag && 'vectors head',
        p.tag === 'runway' && p.scrub && 'runway aircraft',
        p.tag === 'player' && p.play && 'player to play',
        p.arrow && 'arrow',
        p.tag === 'chart' && p.change && 'chart values',
        p.tag === 'chart' && p.total && 'chart total',
        p.tag === 'table' && p.marks && 'table marks',
        p.tones && 'table tones',
        p.tag === 'table' && p.scrub && 'table rows to press',
        p.tag === 'metric' && p.tone && 'metric tone',
        p.detail && 'metric detail',
      ])
        if (parts.includes(part)) has.add(part);
  if (clocks) has.add('clock');
  return has;
}
const placeOf = (p: Item): [number, number] => [p.cx ?? p.x, p.cy ?? p.y];
/** Every word the answer shows. What a person typed is not the answer's. */
const texts = (frame: Frame) =>
  frame.nodes.flatMap((n) =>
    (n.items ?? []).flatMap((p: Item) => [
      p.type === 'text' ? undefined : p.text,
      p.display,
      p.label,
      p.detail,
      ...(p.tag === 'table' || p.tag === 'facts' ? p.rows.flat() : []),
      // The words of a plot, a list of steps and the like. Code, the parts of
      // a string and a formula are quoted, and may say NaN and mean it.
      ...(isPart(p) && !['code', 'tokens', 'formula'].includes(p.tag)
        ? wordsIn([
            ...[p.spans, p.items, p.messages, p.actors, p.nodes, p.edges, p.marks, p.parts, p.unit, p.xTitle, p.yTitle],
            // What a map, cells, a compass, arrows, a runway and a player say.
            ...[p.places, p.tracks, p.rings, p.arcs, p.rays, p.sectors, p.rows, p.pointers, p.needles, p.winds, p.arrows, p.sum, p.captions],
          ])
        : []),
    ])
  );
/** Every text in a list of lists. */
const wordsIn = (value: unknown): string[] =>
  typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(wordsIn) : [];

/** The box of a shape, or about the room of a text, in the group they are in. */
function shapeBox(p: Item): [number, number, number, number] {
  if (p.tag === 'text') return wordsBox({ ...p, text: String(p.text) }, 6.2, 9, 2);
  if (p.tag === 'rect') return [p.x, p.y, p.x + p.width, p.y + p.height];
  if (p.r !== undefined && p.tag !== 'arc')
    return [p.cx - p.r, p.cy - p.r, p.cx + p.r, p.cy + p.r];
  const at: [number, number][] =
    p.tag === 'path'
      ? pathPoints(p.d)
      : p.tag === 'arc'
      ? arcPoints(p)
      : p.points ?? [
          [p.x1, p.y1],
          [p.x2, p.y2],
        ];
  const [xs, ys] = [at.map(([x]) => x), at.map(([, y]) => y)];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
/** What a person would see go wrong in the drawings of a frame, whatever they show. */
function lookOver(frame: Frame, found: Set<string>) {
  for (const { items = [] } of frame.nodes)
    items.forEach((svg: Item, at: number) => {
      if (svg.tag !== 'svg') return;
      // A group has no box of its own. It says where the boxes inside it are.
      const groups = groupsOf(items);
      const parts: Item[] = [];
      const boxes = new Map<Item, number[]>();
      for (let i = at + 1; items[i]?.depth > svg.depth; i++) {
        if (items[i].tag === 'g') continue;
        parts.push(items[i]);
        boxes.set(items[i], boxIn(groups[i], shapeBox(items[i])));
      }
      const words = parts.filter((p) => p.tag === 'text' && p.text?.trim());
      // Twelve units of text get less than nine pixels on a phone.
      if (words.length && svg.width > 453) found.add('small text');
      for (const p of parts) {
        const [left, top, right, bottom] = boxes.get(p) as number[];
        if (right < 0 || bottom < 0 || left > svg.width || top > svg.height)
          found.add(`outside: ${p.text ?? p.label ?? p.tag}`);
        else if (p.tag === 'text' && (left < -4 || right > svg.width + 4 || top < -2 || bottom > svg.height + 2))
          found.add(`cut off: ${p.text}`);
      }
      words.forEach((p, i) => {
        const a = boxes.get(p) as number[];
        for (const q of words.slice(i + 1)) {
          const b = boxes.get(q) as number[];
          if (
            Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 3 &&
            Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 3
          )
            found.add(`overlap: ${p.text} and ${q.text}`);
        }
      });
    });
}
interface Block {
  id: string;
  failure?: 'compile' | 'install' | 'edit';
  why?: string;
  steps: number;
  localEdits: number;
  localChanges: number;
  refused: number;
  broken?: string;
  literalOnly?: true;
  idle: string[];
  /** Historical idle warnings that have a result inside the edited table. */
  tableResults: number;
  /** Idle fields whose drafts are shown separately after a button press. */
  deferredText: number;
  /** Shapes that mostly do not go toward the place they are dragged to. */
  stray: string[];
  /** Shapes no arrow key moves, wherever they were left. */
  stuck: string[];
  /** Chart values that did not become what they were set to, or broke a total. */
  slips: string[];
  /** Parts of drawings nobody can see or read. */
  drawing: string[];
  parts: string[];
  /** When the first part was complete, whatever it holds. */
  firstMs?: number;
  /** When a person could first change or press something. */
  controlMs?: number;
}
function scoreBlock(
  id: string,
  source: string,
  when: (offset: number) => number | undefined,
  observe?: Observe
): Block {
  const block: Block = {
    id,
    steps: 0,
    localEdits: 0,
    localChanges: 0,
    refused: 0,
    idle: [],
    tableResults: 0,
    deferredText: 0,
    stray: [],
    stuck: [],
    slips: [],
    drawing: [],
    parts: [],
  };
  const programs: any[] = [];
  const ready: (number | undefined)[] = [];
  let line = 0;
  let offset = 0;
  const guest = engine.open();
  try {
    const compiler = createCompiler((p: any) => {
      programs.push(p);
      ready.push(when(offset));
    }, 'live');
    try {
      compiler.push(':::jsx\n');
      for (const text of source.split('\n')) {
        line++;
        offset += text.length + 1;
        compiler.push(text + '\n');
      }
      compiler.push(':::\n');
      compiler.finish();
    } catch (error) {
      return {
        ...block,
        failure: 'compile',
        why: `line ${line}: ${(error as Error).message}`,
      };
    }
    let frame!: Frame;
    const local = localReader(renderers);
    try {
      let control: number | undefined;
      programs.forEach((p, i) => {
        frame = guest.install(p);
        if (control === undefined && (
          edits(frame, () => 0).length ||
          frame.nodes.some((node) => node.items?.some((item: Item) => local(item, true)?.probe))
        )) control = ready[i];
      });
      // A block that ends as a refusal was never of use.
      block.firstMs = ready[0];
      block.controlMs = control;
    } catch (error) {
      return {
        ...block,
        failure: 'install',
        why: (error as Error).message.replace(/\s+/g, ' ').slice(0, 200),
      };
    }
    const first = frame;
    const next = random(id);
    const seen = used(frame, guest.clocks().length);
    const unseen = new Set<string>();
    const slips = new Set<string>();
    const look = () => {
      lookOver(frame, unseen);
      observe?.(frame.nodes);
      block.broken ??= brokenText(source, texts(frame));
    };
    look();
    const moved = new Map<string, boolean>();
    const tableResults = new Set<string>();
    // As the client does it, a clock that failed waits for the next edit.
    const still = new Set<string>();
    const drags = new Map<string, { good: number; bad: number }>();
    try {
      // A local edit never generates a guest message. Use the same real
      // controls and visible results as describe, once per opening item.
      const names = new Set<string>();
      controls.set(source, names);
      frame.nodes.forEach((node, n) => {
        node.items?.forEach((p: Item, i: number) => {
          if (p.tag === 'input' || p.tag === 'select' || p.tag === 'choice' ||
              p.press || p.drag || (p.scrub && p.tag !== 'chart'))
            names.add(p.label ?? p.text);
          if (block.steps >= STEPS) return;
          const probe = local(p, true)?.probe;
          if (!probe) return;
          names.add(p.tag + '/' + (p.label ?? ''));
          block.steps++;
          block.localEdits++;
          if (probe.refused) block.refused++;
          else {
            moved.set(`${n}/${i}/${p.label ?? p.tag}`, !!probe.outputChanged);
            if (probe.outputChanged) block.localChanges++;
          }
        });
      });
      for (; block.steps < STEPS; block.steps++) {
        const clocks = guest.clocks().filter((c: { place: string }) => !still.has(c.place));
        if (clocks.length) seen.add('clock');
        if (clocks.length && next() < 0.5) {
          const reply = guest.tick(frame.revision, clocks[0].id);
          if (reply.type === 'stalled') {
            block.refused++;
            still.add(clocks[0].place);
          } else frame = mergeUpdate(frame, reply);
          look();
          continue;
        }
        const all = edits(frame, next);
        if (!all.length) break;
        const edit = all[Math.floor(next() * all.length)];
        const reply = guest.inputMessage(frame.revision, edit.node, edit.code);
        if (reply.type === 'rejected') {
          block.refused++;
          continue;
        }
        const running = clocks.length;
        still.clear();
        const before = JSON.stringify(
          frame.nodes.map((n, i) =>
            i === edit.node
              ? n.items.filter((_: Item, k: number) => k !== edit.item)
              : n
          )
        );
        const previous = frame.nodes[edit.node].items[edit.item];
        const own = JSON.stringify(previous);
        frame = mergeUpdate(frame, reply);
        const after = JSON.stringify(
          frame.nodes.map((n, i) =>
            i === edit.node
              ? n.items.filter((_: Item, k: number) => k !== edit.item)
              : n
          )
        );
        const item = frame.nodes[edit.node].items[edit.item];
        if (item?.tag === 'chart' && typeof edit.code === 'number' && edit.code < 0) {
          const [at, value] = codes.chartValue(edit.code);
          const list: number[] = item.series[0][1];
          if (Math.abs(list[at] - value) > (item.step ?? 1) / 2 + 1e-6)
            slips.add(edit.name);
          const all = list.reduce((a, b) => a + b, 0);
          if (item.total && Math.abs(all - item.total) > 1e-6 * item.total + 0.002)
            slips.add(`${edit.name}: not its total`);
        }
        if (edit.goal && item?.drag && !isPart(item)) {
          const from = placeOf(JSON.parse(own));
          const off = ([x, y]: [number, number]) =>
            Math.hypot(x - (edit.goal?.[0] ?? 0), y - (edit.goal?.[1] ?? 0));
          if (off(from) > 8) {
            const tally = drags.get(edit.name) ?? { good: 0, bad: 0 };
            tally[off(placeOf(item)) < 0.8 * off(from) ? 'good' : 'bad']++;
            drags.set(edit.name, tally);
          }
        }
        const changed =
          own !== JSON.stringify(frame.nodes[edit.node].items[edit.item]);
        // A control that moves while everything else stands still.
        const key = `${edit.node}/${edit.item}/${edit.name}`;
        // The other parts of a total are in the same item. So is what a
        // listing, a plot and the like say about the part that is marked.
        if (
          before !== after ||
          (item?.tag === 'chart' && item.total) ||
          (isPart(item) && changed) ||
          guest.clocks().length !== running
        )
          moved.set(key, true);
        else if (changed) {
          if (!moved.has(key)) moved.set(key, false);
          if (
            previous.tag === 'table' &&
            item?.tag === 'table' &&
            !isDeepStrictEqual(controlOutput(previous), controlOutput(item))
          )
            tableResults.add(key);
        }
        for (const part of used(frame, 0)) seen.add(part);
        look();
      }
    } catch (error) {
      block.failure = 'edit';
      block.why = (error as Error).message.replace(/\s+/g, ' ').slice(0, 200);
    }
    block.stray = [...drags]
      .filter(([, { good, bad }]) => bad > good)
      .map(([name]) => name);
    let revision = frame.revision;
    if (!block.failure)
      block.stuck = frame.nodes.flatMap((node, n) =>
        (node.items ?? []).flatMap((p: Item, i: number) => {
          if (!p.drag || isPart(p)) return [];
          const keys = [
            'ArrowLeft',
            'ArrowRight',
            'ArrowUp',
            'ArrowDown',
          ].filter((key) =>
            keyPlaces(travel(p, drawingOf(node.items, i)), key)
          );
          return keys.some((key) => {
            const reply = guest.inputMessage(
              revision,
              n,
              codes.viewKey(i, key)
            );
            if (reply.type === 'rejected') return false;
            revision = reply.revision;
            // A key that does not move the shape leaves the answer as it was.
            return reply.indices.includes(n);
          })
            ? []
            : [p.label];
        })
      );
    const idle = [...moved].filter(([, did]) => !did);
    block.idle = idle.map(([key]) => key.split('/').slice(2).join('/'));
    block.tableResults = idle.filter(([key]) => tableResults.has(key)).length;
    if (!block.failure && idle.length > block.tableResults) {
      const pending = new Set(idle.map(([key]) => key).filter(key => !tableResults.has(key)));
      block.deferredText = deferredTextResults(first, pending, changes => frameAfter(programs, changes));
    }
    block.parts = [...seen];
    block.slips = [...slips];
    block.drawing = [...unseen];
    return block;
  } finally {
    guest.dispose();
  }
}

/** The programs of one block, or nothing when it does not compile. */
function compile(source: string) {
  const programs: any[] = [];
  try {
    const compiler = createCompiler((p: any) => programs.push(p), 'live');
    compiler.push(':::jsx\n' + source + '\n:::\n');
    compiler.finish();
    return programs;
  } catch {
    return [];
  }
}
/** What a block shows after some changes, or nothing when one is refused. */
function frameAfter(
  programs: any[],
  changes: Change[] = []
): Frame | undefined {
  const guest = engine.open();
  try {
    let frame: Frame | undefined;
    for (const p of programs) frame = guest.install(p);
    for (const change of changes) {
      if (!frame) return undefined;
      const reply = guest.inputMessage(frame.revision, ...change);
      if (reply.type === 'rejected' || reply.type === 'stalled') return undefined;
      frame = mergeUpdate(frame, reply);
    }
    return frame;
  } catch {
    return undefined;
  } finally {
    guest.dispose();
  }
}
/** The block with its controls set to what a sentence names, one or two at once. */
function* settingsNamed(programs: any[], first: Frame, figure: Figure) {
  const words = figure.context.toLowerCase();
  const named = figuresIn(figure.context).map((f) => f.value);
  if (/\b(?:no|none|without|zero)\b/.test(words)) named.push(0);
  const ways: Change[] = [];
  first.nodes.forEach((node, n) =>
    (node.items ?? []).forEach((p: Item, i: number) => {
      const add = (code: number) => ways.push([n, code]);
      if (p.disabled) return;
      if (p.type === 'range' || p.type === 'number') {
        for (const v of named)
          if (v !== p.value && v >= p.min && v <= p.max)
            add(codes.viewChange(i, v));
      } else if (p.type === 'checkbox') add(codes.viewChange(i, !p.checked));
      else if (p.tag === 'select' || p.tag === 'choice')
        p.options.forEach((option: string, o: number) => {
          if (
            o !== p.value &&
            (words.includes(option.toLowerCase()) ||
              named.includes(parseFloat(option)))
          )
            add(codes.viewChange(i, o));
        });
      else if (p.tag === 'button' && p.press) add(i + 1);
    })
  );
  const few = ways.slice(0, 16);
  for (const a of few) yield frameAfter(programs, [a]);
  for (const a of few)
    for (const b of few) if (a !== b) yield frameAfter(programs, [a, b]);
}
/** The figures in the words of a reply against what its blocks open with. */
function agreement(
  text: string,
  sources: string[],
  questions: string[],
  earlier: string[]
) {
  const programs = sources.map(compile);
  const frames = programs.map((p) => frameAfter(p));
  return compareWords({
    words: withoutPrograms(text),
    shown: frames.flatMap((f) => (f ? shownFigures(f) : [])),
    questions,
    earlier,
    source: sources.join('\n'),
    *at(figure): Generator<Shown[]> {
      for (const [i, first] of frames.entries())
        if (first)
          for (const frame of settingsNamed(programs[i], first, figure))
            if (frame) yield shownFigures(frame);
    },
  });
}
/** The controls observed in each installed block, reused across follow-ups. */
const controls = new Map<string, Set<string>>();

function readAnswers(file: string): Answer[] {
  const json = readFileSync(file, 'utf8');
  try {
    return JSON.parse(json);
  } catch {
    // A parser diagnostic can include a fragment of a held answer.
    throw Error('Invalid answers file');
  }
}
const answers = readAnswers(file);
const blocks: Block[] = [];
let wanted = 0,
  answered = 0,
  plain = 0,
  plainKept = 0,
  tokens = 0;
const total: number[] = [];
const compared: { id: string; figures: Judged[] }[] = [];
const followUps: {
  id: string;
  example: boolean;
  /** The words of this reply, for each word of the one before. */
  length: number;
  repeatedWords: number;
  /** Sentences that say an earlier one again, in the same or other words. */
  restated: number;
  repeatedProgram?: number;
  /** Every control was already there: only starting values are new. */
  sameControls?: boolean;
}[] = [];
const matrix = new Map(loadMatrix().map((t) => [t.id, t]));
const quiet = flags.includes('--quiet') || answers.some((a) => isHeld(a.id));
const wordCount = (text: string) =>
  withoutPrograms(text).split(/\s+/).filter(Boolean).length;
const interactive: Answer['replies'] = [];
for (const a of answers)
  a.replies.forEach((r, t) => {
    const found = blocksOf(r.text);
    const sources = found.map((m) => m.source);
    if (sources.length)
      compared.push({
        id: `${a.id}/${t + 1}`,
        figures: agreement(
          r.text,
          sources,
          a.turns.slice(0, t + 1),
          a.replies.slice(0, t).map((x) => withoutPrograms(x.text))
        ),
      });
    found.forEach((m, i) => {
      blocks.push(
        reviewText(m.source, (source, observe) =>
          scoreBlock(
            `${a.id}/${t + 1}/${i + 1}`,
            source,
            (o) => {
              const at = m.offset(o);
              return at === undefined ? undefined : reached(r.marks, at);
            },
            observe
          )
        )
      );
    });
    if (t) {
      const earlier = a.replies.slice(0, t).map((x) => x.text);
      const before = earlier.flatMap((x) => blocksOf(x).map((m) => m.source));
      const names = (source: string) => Array.from(controls.get(source) ?? []);
      const old = new Set(before.flatMap(names));
      const now = sources.flatMap(names);
      followUps.push({
        id: `${a.id}/${t + 1}`,
        example: !!sources.length,
        length: wordCount(r.text) / (wordCount(earlier[t - 1]) || 1),
        repeatedWords: repetition(
          earlier.map(withoutPrograms).join('\n'),
          withoutPrograms(r.text)
        ),
        restated: restated(
          earlier.map(withoutPrograms).join('\n'),
          withoutPrograms(r.text)
        ),
        ...(sources.length &&
          before.length && {
            repeatedProgram: repeatedLines(
              before.join('\n'),
              sources.join('\n')
            ),
            sameControls:
              now.length > 0 && now.every((label) => old.has(label)),
          }),
      });
    }
    const turn = matrix.get(a.id)?.turns[t];
    if (turn?.say === r.question ? turn.ideal.format === 'prose' : a.need === 'plain') {
      plain++;
      if (!found.length) plainKept++;
    } else {
      wanted++;
      if (found.length) answered++;
    }
    if (found.length) interactive.push(r);
    tokens += r.tokens ?? 0;
    total.push(r.ms);
  });
const count = (test: (b: Block) => unknown) => blocks.filter(test).length;
const mix = parts.map((p) => count((b) => b.parts.includes(p)));
// How many kinds of part there effectively are, from 1 to all of them.
const sum = mix.reduce((a, b) => a + b, 0) || 1;
const variety = Math.exp(
  -mix.reduce((h, n) => h + (n ? (n / sum) * Math.log(n / sum) : 0), 0)
);
const figures = compared.flatMap((c) => c.figures);
const having = (verdict: Judged['verdict']) =>
  figures.filter((f) => f.verdict === verdict).length;
const mean = (list: number[]) =>
  Number((list.reduce((a, b) => a + b, 0) / (list.length || 1)).toFixed(2));
const summary = {
  blocks: blocks.length,
  sound: count((b) => !b.failure && !b.broken),
  compileFailures: count((b) => b.failure === 'compile'),
  installFailures: count((b) => b.failure === 'install'),
  endedByAnEdit: count((b) => b.failure === 'edit'),
  showedBrokenText: count((b) => b.broken),
  textWarnings: {
    literalOnly: count((b) => b.literalOnly),
    unresolved: count((b) => b.broken && !b.literalOnly),
  },
  withIdleControl: count((b) => b.idle.length),
  idleWarnings: {
    tableResultsOnly: count(
      (b) => b.idle.length && b.tableResults === b.idle.length
    ),
    deferredTextResults: count(
      (b) => b.deferredText && b.idle.length === b.tableResults + b.deferredText
    ),
    unresolved: count((b) => b.idle.length > b.tableResults + b.deferredText),
  },
  withStrayShape: count((b) => b.stray.length || b.stuck.length),
  withLostAmount: count((b) => b.slips.length),
  withUnreadableDrawing: count((b) => b.drawing.length),
  refusedEdits: blocks.reduce((n, b) => n + b.refused, 0),
  edits: blocks.reduce((n, b) => n + b.steps, 0),
  localEdits: {
    attempted: blocks.reduce((n, b) => n + b.localEdits, 0),
    outputChanged: blocks.reduce((n, b) => n + b.localChanges, 0),
  },
  answerUiWhenUseful: `${answered}/${wanted}`,
  wordsWhenPlain: `${plainKept}/${plain}`,
  variety: Number(variety.toFixed(2)),
  parts: Object.fromEntries(parts.map((p, i) => [p, mix[i]])),
  medianFirstControlMs: middle(blocks.flatMap((b) => b.firstMs ?? [])),
  medianReplyMs: middle(total),
  outputTokens: tokens,
  wordsAndExample: {
    replies: compared.length,
    figures: figures.length,
    agree: having('agrees'),
    differ: having('differs'),
    atAnotherSetting: having('elsewhere'),
    repliesThatDisagree: compared.filter((c) =>
      c.figures.some((f) => ['differs', 'elsewhere'].includes(f.verdict))
    ).length,
  },
  followUps: {
    replies: followUps.length,
    withExample: followUps.filter((f) => f.example).length,
    sameControls: followUps.filter((f) => f.sameControls).length,
    length: mean(followUps.map((f) => f.length)),
    repeatedWords: mean(followUps.map((f) => f.repeatedWords)),
    restated: mean(followUps.map((f) => f.restated)),
    repeatedProgram: mean(followUps.flatMap((f) => f.repeatedProgram ?? [])),
  },
  timing: summarize(
    // Answers in words alone are quick, and would hide the wait for the rest.
    interactive,
    blocks.filter((b) => b.id.endsWith('/1')).flatMap((b) => b.controlMs ?? [])
  ),
};
console.log(JSON.stringify(summary, null, 1));
if (!quiet) {
  for (const b of blocks)
    if (
      b.failure ||
      b.broken ||
      b.idle.length ||
      b.stray.length ||
      b.stuck.length ||
      b.slips.length ||
      b.drawing.length
    )
      console.log(
        b.id,
        '|',
        b.failure ?? '',
        b.why ?? '',
        b.broken ? `${b.literalOnly ? 'literal' : 'shows'} ${b.broken}` : '',
        b.idle.length ? `no external change: ${b.idle.join('; ')}` : '',
        b.tableResults ? `results in table: ${b.tableResults}` : '',
        b.stray.length ? `stray: ${b.stray.join('; ')}` : '',
        b.stuck.length ? `stuck: ${b.stuck.join('; ')}` : '',
        b.slips.length ? `lost amount: ${b.slips.join('; ')}` : '',
        b.drawing.length ? `drawing: ${b.drawing.slice(0, 4).join('; ')}` : ''
      );
  for (const { id, figures } of compared)
    for (const f of figures)
      if (f.verdict === 'differs' || f.verdict === 'elsewhere')
        console.log(
          id,
          '| words say',
          f.text,
          f.verdict === 'differs' ? 'but it opens with' : 'at another setting',
          f.against ?? '',
          '|',
          f.context.trim().slice(0, 160)
        );
  writeFileSync(
    file.replace(/\.json$/, '.score.json'),
    JSON.stringify({ summary, blocks, compared, followUps }, null, 1)
  );
}
