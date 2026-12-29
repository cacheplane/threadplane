/** Run the actual chat graph through each provider's local fixture endpoint. */
import { strict as assert } from 'node:assert';
import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import {
  resolveChatAimockLaunch,
  startAimock,
} from '@threadplane-internal/e2e-harness';
import type { JournalEntry } from 'aimock';

if (process.env.AIMOCK_MODE === 'record') {
  throw new Error('Provider verification requires fixture replay.');
}
const cwd = resolve(__dirname, '..');
const fixtures = resolve(cwd, '../angular/e2e/fixtures');

async function verify(provider: 'openai' | 'anthropic') {
  const launch = resolveChatAimockLaunch(fixtures, provider);
  assert.equal(launch.startOptions.mode, 'replay');
  const server = await startAimock(launch.startOptions);
  try {
    const env = launch.backendEnv(server, {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      ANSWER_UI_INTENT: 'agent',
    });
    await promisify(execFile)(
      'uv',
      [
        'run',
        '--locked',
        '--offline',
        'python',
        '-m',
        'scripts.verify_provider_replay',
      ],
      {
        env,
        cwd,
        timeout: 60_000,
      }
    );
    const response = await fetch(server.url + '/__aimock/journal');
    assert.equal(response.status, 200);
    const journal: JournalEntry[] = await response.json();
    // Two turns with a control change, then one question with a local tool round trip.
    assert.equal(journal.length, 4);
    for (const { path, response } of journal) {
      if (provider === 'anthropic') assert.equal(path, '/v1/messages');
      else assert.match(path, /^\/v1\/(responses|chat\/completions)$/);
      assert.equal(response.status, 200);
      assert.ok(response.fixture);
    }
    const followUp = journal[1].body!.messages;
    assert.ok(
      followUp.some(
        (m) =>
          m.role === 'assistant' &&
          JSON.stringify(m.content).includes('answer-ui-v1')
      )
    );
    const question = followUp.at(-1)!;
    assert.equal(question.role, 'user');
    assert.match(
      JSON.stringify(question.content),
      /Trip distance \(miles\).*450/
    );
    console.log(
      provider +
        ': Answer UI follow-up and tool round trip passed, 4 fixture requests.'
    );
  } finally {
    await server.stop();
  }
}

verify('openai').then(() => verify('anthropic'));
