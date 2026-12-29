/**
 * Replay specific interactions in saved open replies. This is a review aid
 * alongside golden.mts. Unrecognised layouts still need a human check.
 *
 *   node --import tsx eval/scenarios.mts answers.json [another-run.json …]
 */
import { readFileSync } from 'node:fs';
import type { Frame, Program, ViewItem } from '../src/api';
import { compileMessage } from '../src/compiler-api';
import { mergeUpdate } from '../src/protocol';
import { createRuntime } from '../src/runtime';
import { stepBase, stepOf, stepPlace, viewChange, viewMark } from '../src/view/codes';
import { groupsOf, inGroup } from '../src/view/group';
import type { Answer } from './generate.mts';
import { isHeld, loadMatrix } from './matrix.mts';

const clean = (s: string) => s.trim().replaceAll('−', '-');
type Rows = [string, string][];

// SVG paint order need not match reading order. Prefer the explicit output
// heading even when the reference Series also has a column called Score.
function scoreDrawing(items: readonly ViewItem[], svg: number, at: (i: number) => readonly [number, number]) {
  const depth = items[svg].depth;
  let score: number | undefined;
  let series = false;
  for (let i = svg + 1; i < items.length && items[i].depth > depth; i++) {
    if (items[i].tag !== 'text') continue;
    const name = clean(items[i].text ?? '');
    const heading = /^(df|dataframe|s|series)(?:\s*:\s*|\s+)index\s*(?:→|->)\s*(score|value)$/i.exec(name);
    if (heading) {
      if (/^s/i.test(heading[1])) series = true;
      else if (heading[2].toLowerCase() === 'score') return { depth, column: at(i) };
    }
    if (/^(?:(?:df|dataframe)\s+)?score$/i.test(name)) score = i;
  }
  if (score !== undefined) return { depth, column: at(score) };
  return series ? { depth, column: undefined } : undefined;
}

// Pair result labels with their values. A table serving as the selector
// shows the active result in its marked row. Never count control labels,
// code literals or unchanged examples elsewhere in the message as results.
function results(frame: Frame) {
  const rows: Rows = [];
  for (const node of frame.nodes) {
    if (node.type !== 'view') continue;
    const groups = groupsOf(node.items);
    const at = (i: number) => inGroup(groups[i], node.items[i].x ?? 0, node.items[i].y ?? 0);
    let drawing: ReturnType<typeof scoreDrawing>;
    for (const [i, p] of node.items.entries()) {
      if (drawing && p.depth <= drawing.depth) drawing = undefined;
      if (p.tag === 'svg') drawing = scoreDrawing(node.items, i, at);
      if (p.tag === 'metric' || p.tag === 'badge' || p.tag === 'note')
        rows.push([p.label ?? '', p.text ?? '']);
      if (p.tag === 'code' && p.notes?.length === 1) {
        const [[line, note]] = p.notes;
        if (Array.isArray(p.mark) && p.mark.includes(line)) rows.push(['Active result', note]);
      }
      if (p.tag === 'text') {
        const pair = /^(.+?)\s*(?:→|:|=)\s*(.+)$/.exec(clean(p.text ?? ''));
        if (!pair) continue;
        if (drawing && /^\d+$/.test(pair[1])) {
          const [x, y] = at(i);
          if (!drawing.column || x !== drawing.column[0] || y <= drawing.column[1]) continue;
          rows.push([pair[1] + ' score', pair[2]]);
        } else rows.push([pair[1], pair[2]]);
      }
      if (p.tag !== 'facts' && p.tag !== 'table') continue;
      (p.rows as string[][]).forEach(([key, ...values], i) => {
        if (p.scrub && !p.marks?.some((m) => m === i)) return;
        values.forEach((v, j) => rows.push([key + ' ' + (p.head?.[j + 1] ?? ''), v]));
      });
    }
  }
  return rows.map(([k, v]) => [clean(k), clean(v)] as [string, string]);
}

type Target = number | RegExp | 'initial';
type Scenario = {
  id: string;
  steps: [Target, string, (rows: Rows) => boolean][];
};
const has = (rows: Rows, key: RegExp, result: RegExp) =>
  rows.some(([k, v]) => key.test(k) && result.test(v));
const scores = (values: number[]) => (rows: Rows) => {
  // Only a score column or direct label/value pairs can attest to the
  // assignment. A reference column can carry all the right numbers.
  const named = rows.filter(([k]) => /^\d+\s+(?:actual\s+)?score$/i.test(k));
  const pairs = named.length ? named : rows.filter(([k]) => /^\d+$/.test(k));
  return [30, 10, 20].every((key, i) => {
    const cells = pairs.filter(([k]) => k.split(/\s/)[0] === String(key));
    return cells.length > 0 && cells.every(([, v]) => v === String(values[i]));
  });
};
const reads = (size: number) => (rows: Rows) =>
  has(rows, /length|direct/i, /^2$/) && has(rows, /size|computed/i, size === 1 ? /^1$/ : /^2$/);
const immediate = /isVisible|immediate|one.shot|one check|snapshot|original/i;
const retry = /toBeVisible|retr(y|ies|ying)|web.first|locator assertion/i;
const pass = /^(?:pass(?:es|ed)?|true|visible)\b/i;
const remainder = /^(?!.*(?:wrap|normaliz)).*\b(js|javascript)\b/i;
const scenarios: Scenario[] = [
  {
    id: 'code-reading-08',
    steps: [
      [-6, '−6 → JS −1 and Python 4', (r) => has(r, remainder, /^-1$/) && has(r, /python/i, /^4$/)],
      [6, '6 → JS 1 and Python 1', (r) => has(r, remainder, /^1$/) && has(r, /python/i, /^1$/)],
    ],
  },
  {
    id: 'data-shaping-06',
    steps: [
      ['initial', 'Label alignment → 30=7, 10=8, 20=9', scores([7, 8, 9])],
      [/position|array|numpy|\.values/i, 'Position → 30=8, 10=9, 20=7', scores([8, 9, 7])],
    ],
  },
  {
    id: 'testing-03',
    steps: [
      [0, '0 ms → both pass', (r) => has(r, immediate, pass) && has(r, retry, pass)],
      [150, '150 ms → immediate misses, retry waits or passes', (r) =>
        has(r, immediate, /^(?:fail|miss|false|hidden)/i) && has(r, retry, /^(?:pass|wait|retrying|retries|true|visible)/i)],
    ],
  },
  {
    id: 'ui-state-05',
    steps: [
      ['initial', 'Mutation → length 2, computed size 1', reads(1)],
      [/replace|immutable|update|new array|\.set\(/i, 'New array → length 2, computed size 2', reads(2)],
    ],
  },
];

// Only send values the control offers. A trace step numbered 0 does not
// by itself mean that somebody can set an appearance delay of 0 ms.
function action(p: ViewItem, i: number, target: Exclude<Target, 'initial'>) {
  if (p.disabled) return;
  const matches = (name: string) => typeof target === 'number'
    ? new RegExp('^' + (target >= 0 ? '\\+?' : '') + target + '(?:\\s*ms)?$', 'i').test(clean(name))
    : target.test(name);
  // Check the selection as well as the result. A carousel ignoring −6
  // would still show the right remainders for its previous offset of −1.
  const move = (code: number, selected: (after: ViewItem) => boolean) => ({ code, selected });
  if (p.press && matches(p.text ?? p.label ?? ''))
    return move(i + 1, (q) => !p.pressed && q.pressed === true);
  if (p.type === 'checkbox' && matches(p.label ?? ''))
    return move(viewChange(i, !p.checked), (q) => q.checked === !p.checked);
  const option = p.options?.findIndex(matches) ?? -1;
  if (option >= 0) return move(viewChange(i, option), (q) => q.value === option);
  if (p.tag === 'table' && p.scrub) {
    const at = p.rows?.findIndex(([key]) => matches(key)) ?? -1;
    if (at >= 0) return move(viewMark(i, at), (q) => !!q.marks?.some((m) => m === at));
  }
  if (p.tag === 'player' && p.change) {
    const at = p.captions?.findIndex(matches) ?? -1;
    if (at >= 0) return move(viewMark(i, at), (q) => q.step === at);
  }
  const { min, max, step = 1 } = p;
  if (typeof target !== 'number' || min === undefined || max === undefined || target < min || target > max) return;
  if (p.type === 'number' || p.type === 'range') {
    const n = (target - stepBase(min)) / step;
    if (Math.abs(n - Math.round(n)) < 1e-8) return move(viewChange(i, target), (q) => q.value === target);
  }
  if (p.scrub && (p.tag === 'timeline' || p.tag === 'numberline')) {
    const at = stepOf(min, max, step, target);
    if (stepPlace(min, max, step, at) === target) return move(viewMark(i, at), (q) => q.mark === target);
  }
  return;
}

function replay(engine: Awaited<ReturnType<typeof createRuntime>>, programs: Program[], { id, steps }: Scenario) {
  const guest = engine.open();
  try {
    const first = programs.map((p) => guest.install(p)).at(-1);
    if (!first) throw Error('No initial frame');
    let frame = first;
    const timing = id === 'testing-03';
    const edit = (node: number, i: number, move: ReturnType<typeof action>) => {
      if (!move) return 'no matching control';
      const next = guest.inputMessage(frame.revision, node, move.code);
      if ('type' in next) return 'edit refused';
      frame = 'indices' in next ? mergeUpdate(frame, next) : next;
      const updated = frame.nodes[node];
      return updated?.type === 'view' && updated.items[i] && move.selected(updated.items[i]) ? '' : 'selection unverified';
    };
    // For traces the result belongs to the final read. A mode change may
    // restart playback. Don't assume which step the answer opened on.
    function finishTrace() {
      const players = frame.nodes.flatMap((n, node) => n.type !== 'view' ? [] :
        n.items.flatMap((p, i) => p.tag === 'player' && p.change && !p.disabled ? [{ p, node, i }] : []));
      if (players.length !== 1) return;
      const [{ p, node, i }] = players;
      const end = (p.count ?? 1) - 1;
      if (p.step !== end)
        return edit(node, i, { code: viewMark(i, end), selected: (q) => q.step === end });
      return;
    }
    const misses: string[] = [];
    for (const [index, [target, goal, check]] of steps.entries()) {
      if (id === 'ui-state-05' && finishTrace()) {
        misses.push(goal + ' — final read unverified');
        continue;
      }
      const before = results(frame);
      if (target === 'initial') {
        if (!check(before)) misses.push(goal + ' — initial result unverified');
        continue;
      }
      const moves = frame.nodes.flatMap((n, node) => n.type !== 'view' ? [] :
        n.items.map((p, i) => ({ node, i, label: p.label ?? '', move: action(p, i, target) }))
          .filter((m) => m.move && (!timing || (/badge|appear|visible|delay/i.test(m.label) && !/check|sample|timeout/i.test(m.label)))));
      let reason = 'no matching control';
      for (const { node, i, move } of moves.slice(0, 12)) {
        if (!move) continue;
        reason = edit(node, i, move);
        if (reason) continue;
        if (id === 'ui-state-05' && finishTrace()) {
          reason = 'final read unverified';
          continue;
        }
        let after = results(frame);
        // One verdict at a time. Switch both ways at the same badge delay.
        const mode = timing && frame.nodes.flatMap((n, at) => n.type === 'view' ?
          n.items.map((p, j) => ({ p, j, at })) : []).find(({ p }) =>
          p.options?.some((s) => immediate.test(s)) && p.options.some((s) => retry.test(s)));
        if (mode) {
          after = [];
          for (const kind of [immediate, retry]) {
            reason = edit(mode.at, mode.j, action(mode.p, mode.j, kind));
            if (!reason) reason = finishTrace() ?? '';
            if (reason) break;
            const delay = frame.nodes[node];
            if (delay?.type !== 'view' || !delay.items[i] || !move.selected(delay.items[i])) break;
            const result = results(frame).filter(([key]) => /result|verdict|outcome|status/i.test(key) || kind.test(key));
            if (result.length === 1) after.push([kind === immediate ? 'One-shot' : 'Retrying', result[0][1]]);
          }
          if (reason) continue;
        }
        // The second result must become visible after the edit. This
        // rules out static comparisons and control-only changes.
        reason = 'result unverified';
        if (check(after) && (!index || !check(before))) {
          reason = '';
          break;
        }
      }
      if (reason) misses.push(goal + ' — ' + reason);
    }
    return misses;
  } finally {
    guest.dispose();
  }
}

export async function checkScenarios(answers: Answer[]) {
  if (answers.some((a) => isHeld(a.id))) throw Error('Use an open run only');
  const open = loadMatrix().filter((t) => !isHeld(t.id) && t.suite === 'everyday');
  const engine = await createRuntime();
  const reports = [];
  for (const scenario of scenarios) {
    const { id } = scenario;
    const matches = answers.filter((a) => a.id === id);
    if (!matches.length) continue;
    const reply = matches[0].replies[0];
    const expected = open.find((t) => t.id === id)?.turns[0].say;
    if (matches.length !== 1 || !expected || (reply && reply.question !== expected))
      throw Error('Repeated or changed scenario');
    let review: string[];
    try {
      if (!reply || reply.error) throw Error('Missing or failed reply');
      const blocks = compileMessage(reply.text);
      if (!blocks.length) throw Error('No interactive block');
      review = blocks.map((block) => replay(engine, block, scenario)).sort((a, b) => a.length - b.length)[0];
    } catch (err) {
      review = [(err as Error).message.slice(0, 100)];
    }
    reports.push({ turn: id + '.1', observed: !review.length, review });
  }
  return reports;
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const files = process.argv.slice(2);
  if (!files.length) throw Error('Expected open answers.json [another-run.json …]');
  const runs = [];
  for (const file of files) {
    const results = await checkScenarios(JSON.parse(readFileSync(file, 'utf8')));
    runs.push({ file, checked: results.length, observed: results.filter((r) => r.observed).length, results });
  }
  console.log(JSON.stringify(runs, null, 2));
}
