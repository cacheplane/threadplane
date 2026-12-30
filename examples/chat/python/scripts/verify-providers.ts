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
const plans = process.argv.includes('--plans');
assert.deepEqual(process.argv.slice(2), plans ? ['--plans'] : []);
const fixtures = plans
  ? resolve(__dirname, 'provider-plans.json')
  : resolve(cwd, '../angular/e2e/fixtures');

async function verify(provider: 'openai' | 'anthropic') {
  const launch = resolveChatAimockLaunch(fixtures, provider);
  assert.equal(launch.startOptions.mode, 'replay');
  const server = await startAimock(launch.startOptions);
  try {
    const env = launch.backendEnv(server, {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      // Exercise the preview middleware without changing either deployment lock.
      PYTHONPATH: resolve(cwd, '../../../packages/threadplane-middleware/src'),
      PYTHONDONTWRITEBYTECODE: '1',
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
        ...(plans ? ['--plans'] : []),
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
    assert.equal(journal.length, plans ? 6 : 4);
    for (const [index, { path, response, body }] of journal.entries()) {
      if (provider === 'anthropic') assert.equal(path, '/v1/messages');
      else assert.match(path, /^\/v1\/(responses|chat\/completions)$/);
      assert.equal(response.status, 200);
      assert.ok(response.fixture && !response.interrupted);
      assert.ok(!response.source || response.source === 'fixture');
      assert.ok(body);
      const request = JSON.stringify(body);
      assert.equal(
        request.includes('untrusted_controls'),
        !plans && index === 1
      );
      assert.ok(
        !/threadplane_answer_ui|test-not-used|answer_ui_settings/.test(request)
      );
      const planning = plans && (index === 0 || index === 2);
      const searching = index >= journal.length - 2;
      assert.equal(
        request.includes('answerUi'),
        planning,
        'Unexpected planner schema'
      );
      assert.equal(request.includes('search_documents'), searching || !plans);
      assert.equal(
        request.includes('slice: {offset?:N}'),
        plans && index === 1
      );
      assert.equal(
        request.includes('Respond in Markdown. Answer the exact question.'),
        plans ? !planning : !searching,
        'Unexpected Answer UI core prompt'
      );
    }
    if (plans) {
      console.log(
        provider +
          ': Structured plan and tool replay passed, 6 fixture requests.'
      );
      return;
    }
    // The ordinary follow-up never states the distance. The receiver supplies
    // one private note to the provider, with no subsequent reuse.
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
    const text = JSON.stringify(question.content);
    assert.ok(text.includes('At that distance, what is the fuel cost?'));
    assert.ok(text.includes('Trip distance (miles)'));
    assert.equal(text.replaceAll('\\"', '"').split('"value":450').length, 2);
    assert.ok(!/At 450 miles|Added by the app|messages_since_moved/.test(text));
    console.log(
      provider +
        ': Answer UI follow-up and tool round trip passed, 4 fixture requests.'
    );
  } finally {
    await server.stop();
  }
}

verify('openai').then(() => verify('anthropic'));
