/**
 * Put each reply beside the description of its ideal answer, one file per
 * turn, for a judge to read. Then add up what the judges wrote.
 *
 *   npx tsx eval/pack.mts pack <described.json> <out-dir> [--pictures <dir>]
 *   npx tsx eval/pack.mts tally <out-dir> [--quiet]
 *
 * A pack is <id>.<turn>.json. A judge writes <id>.<turn>.verdict.json beside
 * it, in the shape of `Verdict` below. `tally --quiet` prints totals only,
 * for threads that are held back.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { ReplyReport } from './describe.mts';
import { isHeld, loadMatrix, type Ideal } from './matrix.mts';

export interface Pack {
  id: string;
  turn: number;
  domain: string;
  area: string;
  persona: string;
  need: string;
  /** What was said before this turn, and how each reply began. */
  before: { said: string; replied: string }[];
  said: string;
  intent: string;
  ideal: Ideal;
  reply: ReplyReport;
  picture?: string;
}

/** What a judge writes about one reply. */
export interface Verdict {
  id: string;
  turn: number;
  /** 2: the first sentence answers. 1: it answers late. 0: it does not answer. */
  answersFirst: 0 | 1 | 2;
  /** Against the ideal: a block where words were better, or words where a block was needed. */
  format: 'right' | 'overbuilt' | 'underbuilt';
  facts: { claim: string; verdict: 'true' | 'false' | 'unchecked'; note?: string }[];
  elements: { kind: string; status: 'present' | 'substituted' | 'missing'; note?: string }[];
  /** The right controls, with ranges and starting values from the question. */
  controls: 0 | 1 | 2 | 'none';
  /** The drawing or chart, when the ideal has one: readable, faithful, labelled. */
  picture: 0 | 1 | 2 | 'none';
  /** Words and block say the same. */
  agreement: 0 | 1 | 2 | 'none';
  /** A later turn goes on from what was said and set, and does not repeat it. */
  continuity: 0 | 1 | 2 | 'none';
  /** Nothing on screen that does not earn its place. */
  restraint: 0 | 1 | 2;
  /** 5: a reader could not ask for better. 1: of no use. */
  closeness: 1 | 2 | 3 | 4 | 5;
  gaps: {
    /** Whose fault: the model with today's language, a missing piece of the language, the engine, the drawing code, or a wrong fact. */
    type: 'prompt' | 'primitive' | 'engine' | 'render' | 'facts';
    detail: string;
    /** For a missing piece: what to call it. */
    primitive?: string;
  }[];
  /** The one change that would bring it closest to the ideal. */
  best: string;
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { pictures: { type: 'string' }, quiet: { type: 'boolean' } },
  });
  const [command, a, b] = positionals;
  if (command === 'pack' && a && b) {
    const threads = new Map(loadMatrix().map((t) => [t.id, t]));
    const reports: ReplyReport[] = JSON.parse(readFileSync(a, 'utf8'));
    mkdirSync(b, { recursive: true });
    let n = 0;
    for (const reply of reports) {
      const thread = threads.get(reply.id);
      const turn = thread?.turns[reply.turn - 1];
      if (!thread || !turn) continue;
      const earlier = reports.filter((r) => r.id === reply.id && r.turn < reply.turn);
      const picture = values.pictures && resolve(values.pictures, `${reply.id}.${reply.turn}.png`);
      const pack: Pack = {
        id: reply.id,
        turn: reply.turn,
        domain: thread.domain,
        area: thread.area,
        persona: thread.persona,
        need: thread.need,
        before: earlier.map((r) => ({
          said: r.question,
          replied: r.prose.slice(0, 600) + (r.blocks.length ? `\n(${r.blocks.length} block: ${r.blocks.map((k) => k.outline.slice(0, 12).join(' / ')).join(' || ').slice(0, 700)})` : ''),
        })),
        said: turn.say,
        intent: turn.intent,
        ideal: turn.ideal,
        reply,
        ...(picture && existsSync(picture) ? { picture } : {}),
      };
      writeFileSync(resolve(b, `${reply.id}.${reply.turn}.json`), JSON.stringify(pack, null, 1));
      n++;
    }
    console.log(`${n} packs in ${b}`);
  } else if (command === 'tally' && a) {
    const verdicts: Verdict[] = readdirSync(a)
      .filter((f) => f.endsWith('.verdict.json'))
      .map((f) => JSON.parse(readFileSync(resolve(a, f), 'utf8')));
    const packs = readdirSync(a).filter((f) => f.endsWith('.json') && !f.endsWith('.verdict.json')).length;
    const share = (list: unknown[], of: unknown[]) => (of.length ? Math.round((1000 * list.length) / of.length) / 10 : 0);
    const mean = (list: number[]) => (list.length ? Math.round((100 * list.reduce((x, y) => x + y, 0)) / list.length) / 100 : 0);
    const scored = (key: 'controls' | 'picture' | 'agreement' | 'continuity' | 'restraint' | 'answersFirst', of: Verdict[]) =>
      mean(of.map((v) => v[key]).filter((x): x is 0 | 1 | 2 => typeof x === 'number'));
    const total = (of: Verdict[]) => {
      const facts = of.flatMap((v) => v.facts);
      const elements = of.flatMap((v) => v.elements);
      const gaps = of.flatMap((v) => v.gaps);
      const by = (list: string[]) => {
        const n: Record<string, number> = {};
        for (const x of list) n[x] = (n[x] ?? 0) + 1;
        return Object.fromEntries(Object.entries(n).sort((x, y) => y[1] - x[1]));
      };
      return {
        judged: of.length,
        closeness: mean(of.map((v) => v.closeness)),
        closeTo4: share(of.filter((v) => v.closeness >= 4), of),
        ideal5: share(of.filter((v) => v.closeness === 5), of),
        format: by(of.map((v) => v.format)),
        factsTrue: share(facts.filter((f) => f.verdict === 'true'), facts),
        factsFalse: share(facts.filter((f) => f.verdict === 'false'), facts),
        elementsPresent: share(elements.filter((e) => e.status === 'present'), elements),
        elementsMissing: share(elements.filter((e) => e.status === 'missing'), elements),
        answersFirst: scored('answersFirst', of),
        controls: scored('controls', of),
        picture: scored('picture', of),
        agreement: scored('agreement', of),
        continuity: scored('continuity', of),
        restraint: scored('restraint', of),
        gaps: by(gaps.map((g) => g.type)),
        primitives: by(gaps.flatMap((g) => (g.type === 'primitive' && g.primitive ? [g.primitive.toLowerCase()] : []))),
        missingKinds: by(elements.filter((e) => e.status === 'missing').map((e) => e.kind)),
      };
    };
    const open = verdicts.filter((v) => !isHeld(v.id));
    const held = verdicts.filter((v) => isHeld(v.id));
    const threads = new Map(loadMatrix().map((t) => [t.id, t]));
    const report = {
      packs,
      open: total(open),
      held: total(held),
      byDomain: Object.fromEntries(
        (['aviation', 'programming'] as const).map((d) => [d, total(open.filter((v) => threads.get(v.id)?.domain === d))])
      ),
      ...(values.quiet
        ? {}
        : {
            byArea: Object.fromEntries(
              [...new Set(open.map((v) => threads.get(v.id)?.area ?? '?'))].sort().map((area) => {
                const of = open.filter((v) => threads.get(v.id)?.area === area);
                return [area, { judged: of.length, closeness: mean(of.map((v) => v.closeness)) }];
              })
            ),
            worst: open
              .filter((v) => v.closeness <= 2)
              .map((v) => `${v.id}.${v.turn} (${v.closeness}): ${v.best}`)
              .slice(0, 60),
          }),
    };
    writeFileSync(resolve(a, 'tally.json'), JSON.stringify(report, null, 1));
    console.log(JSON.stringify(report, null, 1));
  } else {
    console.error('Usage: pack.mts pack <described.json> <out-dir> [--pictures dir] | tally <out-dir> [--quiet]');
    process.exit(1);
  }
}
