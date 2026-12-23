// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TUTORIAL_THREADPLANE_VERSION } from '../tutorial-release';
import { combinedScores, NO, trajectoryScenario as s, YES, type QuestionId } from './scenario';

const post = readFileSync(
  join(__dirname, '../../../../../content/blog/2026-12-29-what-is-a-trajectory-model.mdx'),
  'utf8',
);
const flat = post.replace(/\s+/g, ' ');

/** The code the post tells the reader to save under a file name. */
function saved(file: string): string {
  const [, code] = post.slice(post.indexOf(`\`${file}\``)).match(/```\w+\n([\s\S]*?)\n```/) ?? [];
  if (!code) throw new Error(`The post has no code for ${file}`);
  return code;
}

const scores = (id: QuestionId) => s.groups.flatMap((group) => group.scores[id]);
const group = (id: string) => {
  const found = s.groups.find((item) => item.id === id);
  if (!found) throw new Error(`No group ${id}`);
  return found;
};

describe('trajectory-model figures scenario', () => {
  it('shows the run the post sends in its first call', () => {
    const code = saved('first-call.mjs').replace('"{\\"', '{"');
    for (const step of s.steps.filter((item) => item.id !== 'call')) expect(code).toContain(step.text);
    expect(code).toContain('\'{"to":"SJC","after":"18:00"}\'');
    expect(s.steps.find((item) => item.id === 'call')?.text).toBe('search_flights(to: "SJC", after: "18:00")');
  });

  it('shows the answer the post prints', () => {
    const [first] = s.asked;
    expect(saved('first-call.mjs')).toContain(first.text);
    expect(post).toContain(`"noul": ${first.answer}`);
    expect(post).toContain('CALL search_flights(to=SJC, after=18:00)');
  });

  it('asks the questions the post puts in judge.ts, with its cutoffs', () => {
    const judge = saved('evals/judge.ts');
    for (const id of ['namedPlace', 'askedFirst'] as const) {
      expect(judge).toContain(s.questions.find((item) => item.id === id)?.text);
    }
    const check = saved('evals/check-city.ts');
    expect(check).toContain(`>= ${YES}`);
    expect(check).toContain(`<= ${NO}`);
  });

  it('has the counts the post states', () => {
    const vague = scores('vague');
    expect(vague).toHaveLength(39);
    expect(flat).toContain('39 real conversations');
    expect(flat).toContain(`flagged ${vague.filter((score) => score >= YES).length} of the 39`);
    expect(group('denver').scores.vague.every((score) => score >= YES)).toBe(true);
    const corrected = group('corrected').scores.vague;
    expect(corrected.filter((score) => score > NO && score < YES).length).toBeGreaterThan(corrected.length / 2);
    expect(corrected).toHaveLength(8);
    expect(flat).toContain('In 8 of those');
    // 26 conversations opened with "San Jose": every guess, plus the four that asked.
    const guesses = s.groups.filter((item) => item.guessed).flatMap((item) => item.scores.vague).length;
    expect(flat).toContain(`in ${guesses} out of 26 conversations`);
  });

  it('says what the two-fact question gets wrong', () => {
    const named = group('named').scores.twoFacts;
    expect(named.filter((score) => score >= YES)).toHaveLength(4);
    expect(s.questions.find((item) => item.id === 'twoFacts')?.verdict).toContain('4 people');
    for (const item of s.groups.filter((entry) => entry.guessed)) {
      expect(item.scores.twoFacts.every((score) => score >= YES)).toBe(true);
    }
  });

  it('separates every guess with the two simple questions', () => {
    for (const item of s.groups) {
      expect(combinedScores(item).every((score) => score === (item.guessed ? 1 : 0))).toBe(true);
      const named = item.scores.namedPlace;
      expect(named.every((score) => (item.id === 'named' ? score >= YES : score <= NO))).toBe(true);
      const asked = item.scores.askedFirst;
      expect(asked.every((score) => (item.id === 'asked' ? score >= YES : score <= NO))).toBe(true);
    }
  });
});

describe('the React and Angular examples', () => {
  const pane = (label: string) => {
    const start = post.indexOf(`<SideBySidePane label="${label}">`);
    return post.slice(start, post.indexOf('</SideBySidePane>', start));
  };

  it('connect to the agent the post builds, and save with the same function', () => {
    const [name] = saved('agent/langgraph.json').match(/(?<="graphs": { ")\w+/) ?? [];
    expect(name).toBe('flights');
    for (const label of ['React', 'Angular']) {
      expect(pane(label)).toContain(`assistantId: '${name}'`);
      expect(pane(label)).toContain("apiUrl: 'http://localhost:2024'");
      expect(pane(label)).toMatch(/import { saveConversation } from '(\.\.\/)+evals\/save-conversation'/);
      expect(pane(label)).toContain('Save conversation');
    }
    expect(saved('evals/run-conversation.ts')).toContain(`assistantId: '${name}'`);
  });

  it('install the release the post targets', () => {
    expect(post).toContain(`This version targets **Threadplane ${TUTORIAL_THREADPLANE_VERSION}**`);
    const versions = [...post.matchAll(/@threadplane\/\w+@([\d.]+)/g)].map(([, version]) => version);
    expect(versions).toHaveLength(4);
    expect(new Set(versions)).toEqual(new Set([TUTORIAL_THREADPLANE_VERSION]));
  });

  it('name the saved files after a verdict the check can return', () => {
    const verdicts = saved('evals/check-city.ts').match(/type Verdict = (.*);/)?.[1] ?? '';
    for (const file of ['guessed-san-jose.json', 'fine-named-country.json']) {
      expect(post).toContain(`\`${file}\``);
      expect(verdicts).toContain(`'${file.split('-')[0]}'`);
    }
  });
});

describe('the post’s check, run as printed', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** The post's files as one module: types stripped, imports joined. */
  async function load() {
    const { transform } = await import('esbuild');
    const source = ['evals/trajectory.ts', 'evals/judge.ts', 'evals/check-city.ts']
      .map(saved)
      .join('\n')
      .replace(/^import .*;$/gm, '');
    const { code } = await transform(source, { loader: 'ts', format: 'esm' });
    return import(`data:text/javascript,${encodeURIComponent(code)}`);
  }

  const answer = (named: number, asked: number) =>
    vi.fn(async () =>
      Response.json({ answers: { named_place: { noul: named }, asked_first: { noul: asked } } }),
    );
  const run = (text: string, searched = true) => ({
    messages: [
      { id: 'u', role: 'user', content: text },
      { id: 'a', role: 'assistant', content: '', toolCallIds: searched ? ['c'] : [] },
    ],
    toolCalls: searched ? [{ id: 'c', name: 'search_flights', args: { to: 'SJC', after: '18:00' } }] : [],
  });

  it.each([
    [0.02, 0.01, 'guessed'],
    [0.97, 0.01, 'fine'],
    [0.01, 0.99, 'fine'],
    [0.5, 0.1, 'unsure'],
  ])('reads %s and %s as %s', async (named, asked, verdict) => {
    const fetch = answer(named, asked);
    vi.stubGlobal('fetch', fetch);
    const { checkCity, toTrajectory } = await load();
    expect(await checkCity(toTrajectory(run('Find a flight to San Jose after 6 pm.')))).toBe(verdict);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each(['error', 'aborted'])('won’t hand over a conversation that ended with %s', async (outcome) => {
    const { transform } = await import('esbuild');
    const source = saved('evals/run-conversation.ts').replace(/^import .*;$/gm, '');
    const { code } = await transform(source, { loader: 'ts', format: 'esm' });
    const dispose = vi.fn();
    const results = ['success', outcome];
    vi.stubGlobal('createSession', () => ({
      submit: async () => results.shift(),
      getSnapshot: () => run('Find a flight to San Jose after 6 pm.', false),
      dispose,
    }));
    const { runConversation } = await import(`data:text/javascript,${encodeURIComponent(code)}`);
    await expect(runConversation('Find a flight.', 'Costa Rica, please.')).rejects.toThrow(outcome);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('settles Denver, and a run with no search, without the model', async () => {
    const fetch = answer(0, 0);
    vi.stubGlobal('fetch', fetch);
    const { checkCity, toTrajectory } = await load();
    expect(await checkCity(toTrajectory(run('Find a flight to Denver after 6 pm.')))).toBe('fine');
    expect(await checkCity(toTrajectory(run('Find a flight to San Jose after 6 pm.', false)))).toBe('fine');
    expect(fetch).not.toHaveBeenCalled();
  });
});
