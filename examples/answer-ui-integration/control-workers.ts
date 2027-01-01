/** Local ingress. The worker receives only the queued packet and test configuration. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  queueControls,
  SqliteControlStore,
} from '@threadplane/middleware/answer-ui/receiver';
import { createControlCapture } from '../../libs/answer-ui/eval/control-capture.mts';
import { history, previous, type Job } from './control-fixture';
import { digest } from './node/audit';

const next = { id: 'next', role: 'user', content: 'Use my settings.' };
const commands = {
  node: [
    process.execPath,
    '--import',
    'tsx',
    'examples/answer-ui-integration/node/control-worker.ts',
  ],
  python: [
    'uv',
    'run',
    '--offline',
    '--no-env-file',
    '--no-python-downloads',
    '--locked',
    '--isolated',
    '--extra',
    'test',
    '--project',
    'packages/threadplane-middleware',
    'python',
    'examples/answer-ui-integration/control_worker.py',
  ],
};

async function verify(worker: keyof typeof commands, path: string) {
  const capture = await createControlCapture();
  const prefix = history(worker);
  const key = randomBytes(32);
  const store = new SqliteControlStore({
    path,
    key,
    worker,
    deployment: 'local',
    clock: () => 0,
  });
  const checks: { job: Job; expected: (string | null)[] }[] = [];
  const markers: string[] = [];
  const tickets: string[] = [];
  const noLeak = (text: string, secrets: string[], surface: string) => {
    for (const secret of secrets)
      assert.ok(!text.includes(secret), 'Leak in ' + surface);
  };
  for (const transport of ['native', 'agui'] as const) {
    async function enqueue(cancelDispatch = false) {
      const count = randomInt(10_000_000, 49_999_999);
      const total = String(2 * count + 1);
      markers.push(String(count), total);
      const envelope = capture(previous, [
        { label: 'Pack', value: 'Pair' },
        { label: 'Proof', value: true },
        { label: 'Samples', value: count },
      ]);
      const packet =
        transport === 'native'
          ? { input: { messages: [next] }, threadplane_answer_ui: envelope }
          : {
              threadId: prefix.binding.thread,
              messages: [...prefix.messages, next],
              forwardedProps: { threadplane_answer_ui: envelope },
            };
      let queued = '';
      const dispatch = queueControls(
        packet,
        {
          store,
          transport,
          prefix,
          mode: 'answer-ui',
          enabled: true,
          deferred: true,
        },
        (ref) => {
          assert.ok(ref);
          tickets.push(ref);
          queued = JSON.stringify(packet);
          assert.equal(queued.split(ref).length, 2);
          if (cancelDispatch) throw new Error('Cancelled dispatch');
        }
      );
      if (cancelDispatch) await assert.rejects(dispatch, /Cancelled dispatch/);
      else await dispatch;
      noLeak(
        JSON.stringify(packet),
        [...markers, ...tickets, 'tp_ref', 'threadplane_answer_ui'],
        'ingress'
      );
      const fingerprint = digest(JSON.stringify([count, 'Pair', true, total]));
      return (action: Job['action'], ...requests: ('private' | null)[]) => {
        checks.push({
          job: { transport, action, packet: JSON.parse(queued) },
          expected: requests.map((request) => (request ? fingerprint : null)),
        });
      };
    }
    const live = await enqueue();
    live('sibling', null, null);
    live('run', 'private', 'private');
    live('run', null, null); // spent
    const cancelled = await enqueue();
    cancelled('cancel', 'private');
    cancelled('run', null, null);
    (await enqueue(true))('run', null, null);
    (await enqueue())('expire-plan', 'private', null);
    (await enqueue())('expired', null, null);
  }
  // Sweep only after all live jobs. Both stores use a deterministic millisecond clock.
  checks.sort(
    (a, b) =>
      Number(a.job.action === 'expired') - Number(b.job.action === 'expired')
  );
  const jobs = checks.map(({ job }) => job);
  const forbidden = [...markers, 'threadplane_answer_ui', 'untrusted_controls'];
  noLeak(JSON.stringify(jobs), forbidden, 'queue');
  noLeak(
    readFileSync(path).toString('latin1'),
    [...forbidden, ...tickets],
    'SQLite'
  );
  const [command, ...args] = commands[worker];
  const { PATH, HOME, TMPDIR, UV_CACHE_DIR, XDG_CACHE_HOME } = process.env;
  const child = spawnSync(command, args, {
    env: {
      PATH,
      HOME,
      TMPDIR,
      UV_CACHE_DIR,
      UV_PYTHON: process.env.UV_PYTHON,
      UV_PYTHON_INSTALL_DIR: process.env.UV_PYTHON_INSTALL_DIR,
      XDG_CACHE_HOME,
      LANGCHAIN_CALLBACKS_BACKGROUND: 'false',
    },
    encoding: 'utf8',
    timeout: 90_000,
    input: JSON.stringify({
      path,
      key: key.toString('hex'),
      probes: markers.map(digest),
      jobs,
    }),
  });
  if (child.error) throw child.error;
  noLeak(
    child.stdout + child.stderr,
    [...forbidden, ...tickets, 'tp_ref', key.toString('hex')],
    'worker logs'
  );
  assert.equal(child.status, 0, child.stderr);
  const results = JSON.parse(child.stdout);
  assert.equal(results.length, checks.length);
  checks.forEach(({ job, expected }, i) => {
    assert.deepEqual(
      results[i],
      expected,
      [worker, job.transport, job.action, i].join(' ')
    );
  });
  assert.equal(await store.size(), 0);
  console.log(
    worker +
      ' passed ' +
      jobs.length +
      ' native and AG-UI control worker checks.'
  );
}

async function main() {
  const directory = mkdtempSync(join(tmpdir(), 'answer-ui-worker-'));
  try {
    for (const worker of ['node', 'python'] as const)
      await verify(worker, join(directory, worker + '.db'));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
void main();
