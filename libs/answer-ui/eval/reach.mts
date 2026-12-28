/**
 * npx tsx eval/reach.mts before.json after.json baseline.json [repeat.json]
 *
 * Supply frozen catalogs and complete generate.mts outputs. Compare each
 * history as saved. Once a prompt changes, later answers may change even
 * when their selected instructions match. Pair open matrix runs to measure
 * reach on either history and recurring omissions/extras on both.
 */
import { readFileSync } from 'node:fs';
import { answerUiLimits } from '@threadplane/content/messages';
import { capabilityCatalog, selectInstructions } from '../server/capabilities';
import type { Answer } from './generate.mts';
import { isHeld, loadMatrix } from './matrix.mts';
import { readReply } from './reply';
import { needsControls, replyInspector } from './rendered';
import type { AnswerUiSelection } from '../src/settings';

const counts = () => ({ direct: 0, downstreamOnly: 0, unaffected: 0 });

function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Invalid saved generation');
}

export async function compareReach(
  before: typeof capabilityCatalog,
  after: typeof capabilityCatalog,
  baseline: Answer[],
  repeat?: Answer[]
) {
  for (const c of [before, after]) {
    if (c?.version !== 1 || !Array.isArray(c.modes) || c.modes.at(-1)?.pattern !== '' ||
        !Array.isArray(c.groups) || ![c.start, c.core, c.end].every(v => typeof v === 'string'))
      throw Error('Invalid catalog');
  }
  check(Array.isArray(baseline) && baseline.length && (repeat === undefined || Array.isArray(repeat)));
  const panel = repeat && new Map(loadMatrix().filter(t => !isHeld(t.id)).map(t => [t.id, t]));
  const other = new Map(repeat?.map(a => [a.id, a]));
  if (repeat) check(other.size === repeat.length && other.size === baseline.length);
  const inspect = await replyInspector(needsControls(before) || needsControls(after));
  const seen = new Set<string>();
  const result = { threads: baseline.length, replayThreads: 0, turns: 0, ...counts() };
  const recurring = { missing: counts(), unwanted: counts() };

  for (const { id, domain, turns, replies } of baseline) {
    check(typeof id === 'string' && id && !seen.has(id) && Array.isArray(turns) && turns.length);
    seen.add(id);
    const runs = [replies];
    const target = panel?.get(id);
    if (repeat) {
      const pair = other.get(id);
      check(pair && target && Array.isArray(pair.turns) && pair.domain === domain && target.domain === domain &&
        target.turns.length === turns.length && pair.turns.length === turns.length &&
        turns.every((q, i) => q === pair.turns[i] && q === target.turns[i].say));
      runs.push(pair.replies);
    }
    check(runs.every(run => Array.isArray(run) && run.length === turns.length));
    const previous: AnswerUiSelection[] = runs.map(() => ({}));
    const history: string[] = [];
    let replay = false;
    for (const [i, question] of turns.entries()) {
      history.push(question);
      const shown: boolean[] = [];
      let direct = false;
      for (const [n, run] of runs.entries()) {
        const reply = run[i];
        check(typeof question === 'string' && reply?.question === question && !reply.error &&
          typeof reply.text === 'string' && reply.text.trim());
        const context = previous[n];
        const old = selectInstructions(history, before, context);
        check(reply.instructionUnits === undefined || reply.instructionUnits === old.length);
        if (old !== selectInstructions(history, after, context)) direct = true;
        // generate.mts ignores incomplete fences for routing. describe.mts
        // includes them when counting a reply's blocks.
        const blocks = readReply(reply.text).parts.filter(p => p.type === 'answer-ui');
        if (i + 1 < turns.length) previous[n] = inspect(reply.text);
        if (reply.text.length <= answerUiLimits().messageUnits) shown.push(blocks.length > 0);
      }
      const key = direct ? 'direct' : replay ? 'downstreamOnly' : 'unaffected';
      result[key]++;
      result.turns++;
      replay ||= direct;
      // Match golden.mts's mixed omissions and unwanted blocks.
      const format = target?.turns[i].ideal.format;
      if (shown.length === 2) {
        if (format === 'prose+block' && shown.every(b => !b)) recurring.missing[key]++;
        if (format === 'prose' && shown.every(Boolean)) recurring.unwanted[key]++;
      }
    }
    if (replay) result.replayThreads++;
  }
  return repeat ? { ...result, recurring } : result;
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  try {
    const args = process.argv.slice(2);
    check(args.length === 3 || args.length === 4);
    const [before, after, baseline, repeat] = args.map(path => JSON.parse(readFileSync(path, 'utf8')));
    console.log(JSON.stringify(await compareReach(before, after, baseline, repeat), null, 2));
  } catch {
    console.error('Expected two v1 catalogs and one complete generation or two matching open matrix runs.');
    process.exitCode = 1;
  }
}
