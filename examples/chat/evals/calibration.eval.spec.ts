import { createSession } from '@threadplane/langgraph';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { startAgentServer, type AgentServer } from './agent-server';
import {
  findSurface,
  GENUI_QUESTIONS,
  judge,
  lastTurn,
  surfaceComponents,
  toTrajectory,
  validateSurface,
  type TrajectoryMessage,
} from './genui-eval';

let server: AgentServer;
beforeAll(async () => {
  server = await startAgentServer();
});
afterAll(() => server?.stop());

// #region break
/** The trajectory with one element taken out of every copy of a json-render spec. */
function withoutElement(trajectory: TrajectoryMessage[], id: string): TrajectoryMessage[] {
  return trajectory.map((message) => {
    if (message.role !== 'assistant' || !message.content.trimStart().startsWith('{'))
      return message;
    const spec = JSON.parse(message.content);
    delete spec.elements[id];
    for (const element of Object.values<{ children?: string[] }>(spec.elements))
      element.children = element.children?.filter((child) => child !== id);
    return { ...message, content: JSON.stringify(spec) };
  });
}
// #endregion break

/**
 * Checks the checks. A judge that scores a broken surface as complete is not
 * measuring completeness, and the only way to find out is to break one.
 */
it('says what the judge makes of a form with a field removed', async () => {
  const session = createSession({
    assistantId: 'chat',
    transcriptNodeNames: ['generate'],
    apiUrl: server.url,
  });
  const outcome = await session.submit({
    message: 'Build a contact form with name, email, and message fields and a Send button.',
    state: { gen_ui_mode: 'json-render' } as never,
  });
  const run = session.getSnapshot();
  await session.dispose();
  // A failed run resolves too, and there is nothing in it to judge.
  expect(outcome).toBe('success');

  const surface = findSurface(run);
  expect(surface?.kind).toBe('json-render');
  expect(validateSurface(surface!), 'problems that keep the surface from drawing whole').toEqual([]);
  const fields = surfaceComponents(surface!).filter((c) => c.type === 'TextField');
  expect(fields).toHaveLength(3);

  const whole = toTrajectory(lastTurn(run));
  const lines = [`whole form        ${await completeness(whole)}`];
  for (const field of fields)
    lines.push(`without ${field.id.padEnd(9)} ${await completeness(withoutElement(whole, field.id))}`);
  console.log(['', 'Calibration: complete (3 = every requested item is present)', ...lines, ''].join('\n'));
});

async function completeness(trajectory: TrajectoryMessage[]): Promise<string> {
  const { complete } = await judge(trajectory, { complete: GENUI_QUESTIONS.complete });
  return `${complete.value.toFixed(2)}${complete.sure ? '' : ' (unsure)'}`;
}
