import { createSession } from '@threadplane/langgraph';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startAgentServer, type AgentServer } from './agent-server';
import {
  findSurface,
  GENUI_QUESTIONS,
  judge,
  lastTurn,
  surfaceComponents,
  toTrajectory,
  validateSurface,
  type Verdict,
} from './genui-eval';

// #region cases
/**
 * Prompts with what a correct turn does: whether it publishes a surface and,
 * where the prompt pins it down, how many inputs the surface has. All made up.
 */
const CASES = [
  { id: 'contact', wantsUi: true, inputs: 3, prompt: 'Build a contact form with name, email, and message fields and a Send button.' },
  { id: 'feedback', wantsUi: true, inputs: 3, prompt: 'Create a feedback form with a 1 to 5 rating, a comments box, and a checkbox asking whether we may follow up.' },
  { id: 'trip', wantsUi: true, inputs: 0, prompt: 'Show me a card summarizing a weekend trip to Lisbon: dates May 9 to 11, hotel in Bairro Alto, budget 600 euros.' },
  { id: 'rsvp', wantsUi: true, inputs: 3, prompt: 'Make an RSVP form for a team dinner: attending yes or no, number of guests, and dietary restrictions.' },
  { id: 'signup', wantsUi: true, inputs: 2, prompt: 'Give me a sign-up form with email and password only. Nothing else.' },
  { id: 'pricing', wantsUi: true, inputs: 0, prompt: 'Render a pricing card with three tiers: Free at $0, Pro at $20, and Team at $50 per month.' },
  { id: 'capital', wantsUi: false, inputs: 0, prompt: 'What is the capital of Portugal? Answer in one sentence.' },
  { id: 'pointer', wantsUi: false, inputs: 0, prompt: 'Explain in two sentences what a JSON pointer is.' },
] as const;

const INPUTS = new Set(['TextField', 'CheckBox', 'ChoicePicker', 'DateTimeInput', 'Slider']);
// #endregion cases

/**
 * The options the example app creates its session with, so the transcript
 * under test is the one a user sees. Without `transcriptNodeNames` the model
 * call inside the json-render tool streams in as a second copy of the surface.
 */
const SESSION = { assistantId: 'chat', transcriptNodeNames: ['generate'] } as const;

let server: AgentServer;
const report: string[] = [];

beforeAll(async () => {
  server = await startAgentServer();
});
afterAll(async () => {
  await server?.stop();
  console.log(['', 'Generative UI evaluation', ...report, ''].join('\n'));
});

/** Asserts on an answer the judge is sure of, and only reports one it is not. */
function check<V extends number | string>(
  name: string,
  verdict: Verdict<V>,
  passes: (value: V) => boolean,
  notes: string[]
) {
  const shown = typeof verdict.value === 'number' ? verdict.value.toFixed(2) : verdict.value;
  if (!verdict.sure) return void notes.push(`${name} ${shown} (unsure)`);
  notes.push(`${name} ${shown}`);
  expect.soft(passes(verdict.value), `${name} = ${shown}\n${verdict.evidence[0] ?? ''}`).toBe(true);
}

describe.each(['a2ui', 'json-render'])('generative UI in %s mode', (mode) => {
  it.each(CASES)('$id', async ({ id, prompt, wantsUi, inputs }) => {
    // #region run
    const session = createSession({ ...SESSION, apiUrl: server.url });
    const outcome = await session.submit({
      message: prompt,
      state: { gen_ui_mode: mode } as never,
    });
    const run = session.getSnapshot();
    await session.dispose();
    expect(outcome).toBe('success');
    // #endregion run

    // #region exact
    // Exact checks first: they are free, offline and never unsure.
    const surface = findSurface(run);
    expect(Boolean(surface), 'a surface is published only when one was asked for').toBe(wantsUi);
    if (surface) {
      // The chat picks the renderer by the first characters of the reply, so a
      // form without its marker is not drawn, however valid the rest is.
      expect(surface.kind, 'the reply starts the way its mode requires').toBe(mode);
      expect(validateSurface(surface), 'problems that keep the surface from drawing whole').toEqual([]);
    }
    // What the prompt pins down is counted, not judged.
    const found = surface
      ? surfaceComponents(surface).filter((c) => INPUTS.has(String(c.type))).length
      : 0;
    expect.soft(found, 'inputs on the surface').toBe(inputs);
    const surfaces = lastTurn(run).messages.filter(
      (message) => message.role === 'assistant' && message.content === surface?.text
    );
    expect.soft(surfaces.length, 'the turn holds the surface once').toBe(surface ? 1 : 0);
    // #endregion exact

    // #region judged
    // Then the questions no schema answers, about this turn alone.
    const verdict = await judge(toTrajectory(lastTurn(run)), GENUI_QUESTIONS);
    const notes: string[] = [`inputs ${found}`];
    check('rendered', verdict.rendered, (p) => (p >= 0.5) === wantsUi, notes);
    check('wanted', verdict.wanted, (p) => (p >= 0.5) === wantsUi, notes);
    // These two are about a published surface, so they count only when there is one.
    if (surface) {
      check('complete', verdict.complete, (level) => Math.round(level) === 3, notes);
      check('extras', verdict.extras, (p) => p < 0.5, notes);
    }
    // #endregion judged
    report.push(`  ${mode.padEnd(12)} ${id.padEnd(9)} ${notes.join(' · ')}`);
  });
});
