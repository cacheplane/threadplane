import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { statusOf } from '../../../docs/rehype-readable-tables';
import { runtimeSwapScenario as s, type WireRow } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const fixture = (name: string) => read(`libs/ag-ui/fixtures/runtime-transcripts/${name}`);
const body = (path: string) => read(path).split('\n---\n').slice(1).join('\n---\n');

const post = body('apps/website/content/blog/2026-08-31-we-measured-the-runtime-swap.mdx');
const guide = read('apps/website/content/docs/choosing-an-adapter/index.mdx');
const runtimesIntro = read('apps/website/content/docs/angular/runtimes/getting-started/introduction.mdx');
const strandsAgent = read('cockpit/runtimes/aws-strands/python/src/agent.py');

type Event = Record<string, unknown> & { type: string };

/** The events of a recorded SSE transcript, in order. */
function events(name: string): Event[] {
  return fixture(name)
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => JSON.parse(line.slice('data: '.length)) as Event);
}

/** A transcript as the figure lists it: consecutive repeats counted, pause signals marked. */
function wire(list: readonly Event[]): WireRow[] {
  const rows: (WireRow & { n: number })[] = [];
  for (const event of list) {
    const outcome = (event['outcome'] as { type?: string } | undefined)?.type;
    const detail =
      event.type === 'CUSTOM'
        ? String(event['name'])
        : event.type === 'RUN_FINISHED' && outcome
          ? `outcome: ${outcome}`
          : undefined;
    const pause =
      (event.type === 'CUSTOM' && event['name'] === 'on_interrupt') ||
      (event.type === 'RUN_FINISHED' && outcome === 'interrupt');
    const last = rows.at(-1);
    if (last && last.type === event.type && last.detail === detail) {
      last.n += 1;
      continue;
    }
    rows.push({ type: event.type, n: 1, ...(detail && { detail }), ...(pause && { pause: true as const }) });
  }
  return rows.map(({ n, ...row }) => (n > 1 ? { ...row, repeat: `×${n}` } : row));
}

/** Normalizes a JSON document so formatting doesn't matter. */
const same = (text: string) => JSON.parse(text) as unknown;

describe('runtime-swap scenario', () => {
  it('lists each recorded pause exactly as the transcript has it', () => {
    for (const runtime of s.runtimes) {
      expect(runtime.wire, runtime.fixture).toEqual(wire(events(runtime.fixture)));
      expect(runtime.wire.some((row) => row.pause), runtime.fixture).toBe(true);
    }
  });

  it('marks the pause signal each runtime uses', () => {
    const [strands, maf, mastra] = s.runtimes;
    for (const runtime of [strands, maf]) {
      const pauses = runtime.wire.filter((row) => row.pause);
      expect(pauses).toEqual([{ type: 'RUN_FINISHED', detail: 'outcome: interrupt', pause: true }]);
      expect(runtime.wire.some((row) => row.detail === 'on_interrupt')).toBe(false);
    }
    expect(mastra.wire.filter((row) => row.pause).map((row) => row.type)).toEqual(['CUSTOM', 'RUN_FINISHED']);
    expect(strands.signal).toBe(maf.signal);
  });

  it('shows recorded requests and replies, verbatim', () => {
    const [strands, maf, mastra] = s.runtimes;

    const strandsRequest = same(fixture('strands-resume.request.json')) as { resume: unknown };
    expect(strands.results.after.fixture).toBe('strands-resume.request.json');
    expect(same(strands.results.after.evidence ?? '')).toEqual({ resume: strandsRequest.resume });

    const reply = events('maf-hitl-resume.sse')
      .filter((event) => event.type === 'TEXT_MESSAGE_CONTENT')
      .map((event) => event['delta'])
      .join('');
    expect(maf.results.after.fixture).toBe('maf-hitl-resume.sse');
    expect(maf.results.after.evidence).toBe(reply);
    expect(reply).toContain('10 steps');

    const mastraRequest = same(fixture('mastra-resume-correct.request.json')) as { forwardedProps: unknown };
    expect(mastra.results.after.fixture).toBe('mastra-resume-correct.request.json');
    expect(same(mastra.results.after.evidence ?? '')).toEqual({ forwardedProps: mastraRequest.forwardedProps });
  });

  it('replays the old adapter for the before state, and says so', () => {
    const replay = JSON.parse(readFileSync(join(__dirname, 'pre-888-replay.json'), 'utf8')) as {
      adapter: string;
      results: { fixture: string; interrupt: unknown; status: string; outcome: string }[];
    };
    expect(replay.adapter).toContain('3666eb38c');
    const [strands, maf] = s.runtimes;
    for (const runtime of [strands, maf]) {
      const before = runtime.results.before;
      const replayed = replay.results.find((result) => result.fixture === before.fixture);
      expect(replayed, before.fixture).toMatchObject({ interrupt: null, status: 'idle', outcome: 'success' });
      expect(before.fixture).toBe(runtime.fixture);
      expect(before.status).toBe('Finished as a success');
      expect(before.replayedThrough).toContain('before #888');
      expect(before.evidence).toBeUndefined();
    }
    // Every other result is a recording, not a replay.
    for (const runtime of s.runtimes) expect(runtime.results.after.replayedThrough).toBeUndefined();
  });

  it('labels the Mastra request with the pause it answered', () => {
    const [, , mastra] = s.runtimes;
    const shown = events(mastra.fixture)[0]['runId'];
    const answered = (same(fixture('mastra-resume-correct.request.json')) as {
      forwardedProps: { command: { interruptEvent: { runId: string } } };
    }).forwardedProps.command.interruptEvent.runId;
    expect(answered).not.toBe(shown);
    expect(events('mastra-reinterrupt.sse')[0]['runId']).toBe(answered);
    expect(mastra.results.after.evidenceLabel).toContain(`second pause, ${answered}`);
  });

  it("records Mastra's second pause when the resume carried no identity", () => {
    const [, , mastra] = s.runtimes;
    expect(mastra.results.before.fixture).toBe('mastra-reinterrupt.sse');
    const again = events('mastra-reinterrupt.sse');
    expect(again.at(-1)).toMatchObject({ type: 'RUN_FINISHED', outcome: { type: 'interrupt' } });
    expect(again.some((event) => event['name'] === 'on_interrupt')).toBe(true);
    // The identity the fixed request carries is the one the re-interrupt names.
    const toolCallId = JSON.parse(String(again.find((e) => e['name'] === 'on_interrupt')?.['value']))['toolCallId'];
    expect(mastra.results.after.evidence).toContain(toolCallId);
  });

  it('every fixture it names is committed', () => {
    for (const runtime of s.runtimes) {
      for (const name of [runtime.fixture, runtime.results.before.fixture, runtime.results.after.fixture]) {
        expect(() => fixture(name), name).not.toThrow();
      }
    }
  });

  it('the runtime examples share one app.config.ts, with no interrupt transport', () => {
    const [first, ...rest] = s.sharedConfig.map((path) => read(`${path}/src/app/app.config.ts`));
    for (const other of rest) expect(other).toBe(first);
    expect(first).toContain("from '@threadplane/ag-ui'");
    expect(first).not.toContain('interruptTransport');
  });

  it("uses the Strands example's own schedule and booking hook", () => {
    const { prior, booking } = s.snapshot;
    expect(strandsAgent).toContain('"tuesday": ["10:00", "15:00"]');
    expect(prior.availability.slots).toEqual(['10:00', '15:00']);
    expect(strandsAgent).toContain('return {"availability": None, "booking": None}');
    expect(strandsAgent).toContain('state_from_args=booking_state');
    for (const key of Object.keys(booking)) expect(strandsAgent).toContain(`"${key}"`);
    expect(strandsAgent).toContain('"status": "pending"');
    expect(strandsAgent).toContain('every hook here returns the COMPLETE state object');
    // The booking's values are illustrative: the hook fills decisionId from the
    // tool call, and no recorded Strands run used this example's book_meeting.
    expect(strandsAgent).toContain('"decisionId": context.tool_use_id');
    expect(booking.decisionId).toBe('<the tool call’s id>');
    expect(fixture('strands-interrupt.sse')).not.toContain('book_meeting');
    expect(strandsAgent).toContain(`"${booking.slot.split(' ')[1]}"`);
    expect(read('apps/website/src/components/blog/figures/runtime-swap/SnapshotStateFigure.tsx')).toContain(
      'Illustrative values',
    );
  });

  it('matches the measured table the docs publish', () => {
    for (const { runtime, cells } of s.matrix) {
      const [name, qualifier] = runtime.split(' (');
      const row = `| **${name}** (${qualifier} | ${cells.join(' | ')} |`;
      // The guide qualifies each status with the provider's implementation.
      const provider = name === 'LangGraph' ? 'LangGraph bridge' : name;
      const guideRow = guide.split('\n').find((line) => line.startsWith(`| ${provider} |`));
      expect(guideRow?.split('|').slice(2, -1).map(statusOf), runtime).toEqual(
        cells.map((value) => value.toLowerCase()),
      );
      expect(runtimesIntro, runtime).toContain(row);
      expect(post, runtime).toContain(`| ${runtime} | ${cells.join(' | ')} |`);
    }
  });

  it('spells composed copy as whole literals', () => {
    for (const file of ['PauseReplayFigure.tsx', 'SnapshotStateFigure.tsx']) {
      const source = readFileSync(join(__dirname, file), 'utf8');
      const phrases = [...source.matchAll(/`([^`]*)`/g)]
        .map(([, text]) => text)
        .filter((text) => text.includes('${') && /[A-Za-z]/.test(text.replace(/\$\{[^}]*\}/g, '')));
      expect(phrases, file).toEqual([]);
    }
  });

  it('matches the post', () => {
    expect(post).toContain('<PauseReplayFigure />');
    expect(post).toContain('<SnapshotStateFigure />');
    for (const pr of Object.values(s.fixes)) expect(post).toContain(`/pull/${pr})`);
    expect(post).toContain('August 31, 2026');
    expect(s.measuredOn).toBe('2026-08-31');
    expect(runtimesIntro).toContain(`On ${s.measuredOn} the package was run against three runtimes`);
    for (const name of ['strands-interrupt.sse', 'strands-resume.request.json', 'mastra-interrupt.sse', 'mastra-reinterrupt.sse']) {
      expect(post).toContain(name);
    }
    for (const runtime of s.runtimes) expect(post).toContain(runtime.name);
    // The December change the post reports is the one the Mastra page records.
    expect(post).toContain('December 15, 2026');
    expect(read('apps/website/content/docs/angular/runtimes/mastra/how-it-connects.mdx')).toContain(
      'The Angular example was verified with the default resume on 2026-12-15.',
    );
    expect(post).toContain('`npx nx test ag-ui`'.slice(1, -1));
    // The before state is a replay of the old adapter, and the post says so.
    expect(post).toContain('We replayed both recordings through the adapter as it was just before the fix');
    // Subagent support is pointed at committed evidence, not asserted.
    expect(post).not.toContain('stream live');
    expect(post).toContain('cockpit/runtimes/aws-strands/python/docs/wire-capture-subagents.md');
    expect(read('cockpit/runtimes/aws-strands/python/docs/wire-capture-subagents.md')).toContain('SUBAGENT_');
  });
});
