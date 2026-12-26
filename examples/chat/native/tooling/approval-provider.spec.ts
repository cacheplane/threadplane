import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createServer, request } from 'node:http';
import {
  mkdtempSync,
  mkdirSync,
  existsSync,
  rmSync,
  writeFileSync,
  readFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runApprovalProvider } from './approval-provider';
import * as approval from './approval-provider';
import { frameworkDependencies } from './commands.mjs';
import { runCanonicalProvider } from './canonical-provider';
import { collectInstalledProviderPackages as collect } from './canonical-provider';

const root = resolve(process.cwd());
const node = (source: string) => ({
  command: process.execPath,
  args: ['-e', source],
  cwd: root,
  env: process.env,
});
const server = (port: number, rejectDeletion = false) =>
  node(`
 const http=require('node:http');
 const s=http.createServer((q,r)=>{if(${rejectDeletion}&&q.method==='DELETE')r.statusCode=500;r.setHeader('content-type','application/json');r.end(q.url==='/ok'?'{}':JSON.stringify([{graph_id:'chat',assistant_id:'chat'}]));});
 s.listen(${port},'127.0.0.1',()=>console.log('API: http://127.0.0.1:${port}\\nApplication started up in 0.001s'));
 s.on('error',()=>process.exit(9));
`);
function owned(t: TestContext) {
  const temporaryParent = mkdtempSync(
    join(tmpdir(), 'approval-lifetime-test-')
  );
  t.after(() => rmSync(temporaryParent, { recursive: true, force: true }));
  return temporaryParent;
}
const operations = {
  prepare: async () => {},
  providerCommand: async ({ port }: { port: number }) => server(port),
  exercise: async () => ({ proof: 'lifecycle control only' }),
};

test('lifecycle overrides preserve only unaccepted diagnostics after confirmed cleanup', async (t) => {
  const temporaryParent = owned(t);
  const evidenceDirectory = join(temporaryParent, 'evidence');
  const result = await runApprovalProvider({
    root,
    temporaryParent,
    evidenceDirectory,
    operations,
  });
  assert.equal(existsSync(result.temporary), false);
  assert.equal(existsSync(join(evidenceDirectory, 'evidence.json')), false);
  const capture = JSON.parse(
    readFileSync(join(evidenceDirectory, 'capture.json'), 'utf8')
  );
  assert.equal(capture.accepted, false);
  assert.equal(capture.testOperations, true);
  assert.equal(result.accepted, false);
  assert.equal(
    JSON.parse(readFileSync(join(evidenceDirectory, 'cleanup.json'), 'utf8'))
      .removed,
    true
  );
  assert.equal(typeof approval.acceptApprovalCapture, 'function');
  assert.throws(
    () => approval.acceptApprovalCapture(result, evidenceDirectory),
    /test operations/i
  );
  assert.equal(existsSync(join(evidenceDirectory, 'evidence.json')), false);
});

test('concrete acceptance failure after safe cleanup leaves diagnostics without accepted evidence', async (t) => {
  const temporaryParent = owned(t);
  const evidenceDirectory = join(temporaryParent, 'evidence');
  const result = await runApprovalProvider({
    root,
    temporaryParent,
    evidenceDirectory,
    operations,
  });
  assert.equal(existsSync(result.temporary), false);
  // A controlled boundary capture, not evidence of actual provider acceptance.
  assert.equal(result.accepted, false);
  const invalid = { ...result, testOperations: false, proof: { cases: [] } };
  assert.equal(typeof approval.acceptApprovalCapture, 'function');
  assert.throws(
    () => approval.acceptApprovalCapture(invalid, evidenceDirectory),
    /directory/i
  );
  assert.equal(existsSync(join(evidenceDirectory, 'capture.json')), true);
  assert.equal(existsSync(join(evidenceDirectory, 'cleanup.json')), true);
  assert.equal(existsSync(join(evidenceDirectory, 'evidence.json')), false);
});

test('diagnostic persistence failure still closes owned resources and retains inputs', async (t) => {
  const temporaryParent = owned(t);
  const evidenceDirectory = join(temporaryParent, 'not-a-directory');
  writeFileSync(evidenceDirectory, 'owned blocker');
  const pids: number[] = [];
  let temporary = '',
    url = '';
  await assert.rejects(
    runApprovalProvider({
      root,
      temporaryParent,
      evidenceDirectory,
      onChild: (_name, pid) => pids.push(pid),
      operations: {
        ...operations,
        exercise: async (context) => {
          temporary = context.temporary;
          url = context.url;
          return {};
        },
      },
    }),
    /cleanup failed; temporary files retained/
  );
  assert.ok(pids.length);
  for (const pid of pids)
    assert.throws(() => process.kill(-pid, 0), { code: 'ESRCH' });
  await assert.rejects(fetch(url));
  assert.equal(existsSync(join(temporary, 'provider/uv.lock')), true);
});

test('unknown or unavailable concrete scenarios reject before preparation', async (t) => {
  const temporaryParent = owned(t);
  for (const scenario of ['unknown', undefined]) {
    await assert.rejects(
      Reflect.apply(runCanonicalProvider, undefined, [
        scenario,
        {
          root,
          temporaryParent,
          operations: {
            ...operations,
            prepare: async () =>
              assert.fail('must not prepare an unavailable scenario'),
          },
        },
      ]),
      /Unknown or unavailable canonical scenario/
    );
  }
});

test('exercise failure preserves the final observed requests as unaccepted diagnostics', async (t) => {
  const temporaryParent = owned(t);
  const evidenceDirectory = join(temporaryParent, 'evidence');
  let temporary = '';
  await assert.rejects(
    runApprovalProvider({
      root,
      temporaryParent,
      evidenceDirectory,
      operations: {
        ...operations,
        exercise: async (context) => {
          temporary = context.temporary;
          const response = await fetch(
            context.url + '/observed-before-failure'
          );
          await response.text();
          throw new Error('controlled exercise failure');
        },
      },
    }),
    /controlled exercise failure/
  );
  assert.equal(existsSync(temporary), false);
  const capture = JSON.parse(
    readFileSync(join(evidenceDirectory, 'capture.json'), 'utf8')
  );
  assert.equal(capture.accepted, false);
  assert.deepEqual(
    capture.requests.map((q: { path: string }) => q.path),
    ['/observed-before-failure']
  );
  assert.equal(capture.requests[0].status, 200);
  assert.equal(existsSync(join(evidenceDirectory, 'evidence.json')), false);
});

test('observer rejects destination-changing targets without contacting an owned trap', async (t) => {
  const temporaryParent = owned(t);
  const trapped: string[] = [];
  const trap = createServer((q, r) => {
    trapped.push(q.url!);
    r.end('escaped');
  });
  await new Promise<void>((yes) => trap.listen(0, '127.0.0.1', yes));
  t.after(() => new Promise<void>((yes) => trap.close(() => yes())));
  const address = trap.address();
  assert.ok(address && typeof address !== 'string');
  const destination = `127.0.0.1:${address.port}`;
  const result = await runApprovalProvider({
    root,
    temporaryParent,
    operations: {
      ...operations,
      exercise: async ({ url }) => {
        const observer = new URL(url);
        const send = (path: string) =>
          new Promise<{ status: number; body: string }>((yes, no) => {
            const outgoing = request(
              {
                hostname: '127.0.0.1',
                port: observer.port,
                path,
                headers: { host: destination },
              },
              (response) => {
                let body = '';
                response.setEncoding('utf8');
                response.on('data', (chunk) => {
                  body += chunk;
                });
                response.once('end', () =>
                  yes({ status: response.statusCode!, body })
                );
                response.once('error', no);
              }
            );
            outgoing.setTimeout(2_000, () =>
              outgoing.destroy(new Error('Observer request deadline'))
            );
            outgoing.once('error', no);
            outgoing.end();
          });
        const invalid = [
          `http://${destination}/absolute`,
          `//${destination}/relative`,
          `/\\${destination}/backslash`,
          `\\\\${destination}/backslashes`,
          '/path\\segment',
          '/path#fragment',
        ];
        const replies = [];
        for (const path of invalid) replies.push(await send(path));
        assert.deepEqual(
          trapped,
          [],
          'No untrusted target may reach the second owned server'
        );
        assert.deepEqual(
          replies.map((reply) => reply.status),
          invalid.map(() => 400)
        );
        const validPath =
          '/threads/owned/history?next=http%3A%2F%2F' + destination;
        const normal = await send(validPath);
        assert.equal(normal.status, 200);
        assert.deepEqual(JSON.parse(normal.body), [
          { graph_id: 'chat', assistant_id: 'chat' },
        ]);
        assert.deepEqual(trapped, []);
        return { validPath };
      },
    },
  });
  assert.deepEqual(
    result.requests.map((q) => q.path),
    [result.proof.validPath]
  );
  assert.equal(result.requests[0].status, 200);
});

test('provider startup failure rejects and removes only its owned files', async (t) => {
  const temporaryParent = owned(t);
  const marker = join(temporaryParent, 'unrelated');
  writeFileSync(marker, 'keep');
  let temporary = '';
  await assert.rejects(
    runApprovalProvider({
      root,
      temporaryParent,
      operations: {
        ...operations,
        providerCommand: async (context) => {
          temporary = context.temporary;
          return node('process.exit(7)');
        },
      },
    }),
    /provider.*exited/i
  );
  assert.ok(temporary);
  assert.equal(existsSync(temporary), false);
  assert.equal(existsSync(marker), true);
});

test('external abort during preparation closes its group before deleting inputs', async (t) => {
  const temporaryParent = owned(t),
    controller = new AbortController();
  let pid = 0,
    temporary = '';
  await assert.rejects(
    runApprovalProvider({
      root,
      temporaryParent,
      signal: controller.signal,
      operations: {
        ...operations,
        prepare: async (context) => {
          temporary = context.temporary;
          const running = context.run(
            'preparation',
            node('setInterval(()=>{},1000)')
          );
          pid = running.pid;
          controller.abort();
          await running.done;
        },
      },
    }),
    /abort/i
  );
  assert.ok(pid > 0);
  assert.throws(() => process.kill(-pid, 0), { code: 'ESRCH' });
  assert.equal(existsSync(temporary), false);
});

test('an occupied requested port fails and preserves its unrelated listener', async (t) => {
  const temporaryParent = owned(t);
  const unrelated = createServer((_q, r) => r.end('still here'));
  await new Promise<void>((yes) => unrelated.listen(0, '127.0.0.1', yes));
  t.after(() => new Promise<void>((yes) => unrelated.close(() => yes())));
  const address = unrelated.address();
  assert.ok(address && typeof address !== 'string');
  await assert.rejects(
    runApprovalProvider({
      root,
      temporaryParent,
      port: address.port,
      operations,
    }),
    /EADDRINUSE|occupied/i
  );
  assert.equal(
    await (await fetch(`http://127.0.0.1:${address.port}`)).text(),
    'still here'
  );
});

test('leader exit with a remaining descendant closes the whole owned group', async (t) => {
  const temporaryParent = owned(t);
  let temporary = '',
    pid = 0;
  await assert.rejects(
    runApprovalProvider({
      root,
      temporaryParent,
      operations: {
        ...operations,
        providerCommand: async (context) => {
          temporary = context.temporary;
          return node(
            `const {spawn}=require('node:child_process'); spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'}); process.exit(4);`
          );
        },
      },
      onChild: (name, childPid) => {
        if (name === 'provider') pid = childPid;
      },
    }),
    /provider.*exited/i
  );
  assert.ok(pid > 0);
  assert.throws(() => process.kill(-pid, 0), { code: 'ESRCH' });
  assert.equal(existsSync(temporary), false);
});

test('successful provider lifetime closes model and provider without launching a UI', async (t) => {
  const temporaryParent = owned(t),
    children: string[] = [],
    pids: number[] = [];
  const result = await runApprovalProvider({
    root,
    temporaryParent,
    operations,
    onChild: (name, pid) => {
      children.push(name);
      pids.push(pid);
    },
  });
  assert.deepEqual(children, ['provider']);
  assert.equal(result.proof.proof, 'lifecycle control only');
  assert.equal(existsSync(result.temporary), false);
  for (const pid of pids)
    assert.throws(() => process.kill(-pid, 0), { code: 'ESRCH' });
  await assert.rejects(fetch(result.modelUrl));
});

test('unconfirmed cleanup retains owned inputs even after a successful proof', async (t) => {
  const temporaryParent = owned(t);
  const evidenceDirectory = join(temporaryParent, 'evidence');
  let temporary = '';
  await assert.rejects(
    runApprovalProvider({
      root,
      temporaryParent,
      evidenceDirectory,
      operations: {
        ...operations,
        exercise: async (context) => {
          temporary = context.temporary;
          return {};
        },
      },
      killProcessGroup(pid, signal) {
        // Actually close our child, but refuse to attest that the group disappeared.
        if (signal !== 0) {
          try {
            process.kill(pid, signal);
          } catch {}
        }
        throw Object.assign(new Error('Cannot confirm owned group'), {
          code: 'EPERM',
        });
      },
    }),
    /cleanup failed; temporary files retained/
  );
  assert.equal(existsSync(join(temporary, 'provider/uv.lock')), true);
  assert.equal(existsSync(join(evidenceDirectory, 'evidence.json')), false);
  assert.equal(
    JSON.parse(readFileSync(join(evidenceDirectory, 'capture.json'), 'utf8'))
      .accepted,
    false
  );
});

test('abort leaves provider and observer alive until the installed owner finishes cleanup', async (t) => {
  const temporaryParent = owned(t),
    controller = new AbortController();
  const ready = join(temporaryParent, 'ready'),
    cleaned = join(temporaryParent, 'cleaned');
  const evidenceDirectory = join(temporaryParent, 'evidence');
  await assert.rejects(
    runApprovalProvider({
      root,
      temporaryParent,
      signal: controller.signal,
      evidenceDirectory,
      operations: {
        ...operations,
        exercise: async (context) => {
          const running = context.run(
            'installed session',
            node(`
        const fs=require('node:fs');
        process.once('SIGTERM',async()=>{
          try {const r=await fetch(${JSON.stringify(
            context.url + '/cleanup'
          )});if(!r.ok)throw Error();fs.writeFileSync(${JSON.stringify(
              cleaned
            )},'ok');fs.writeFileSync(${JSON.stringify(
              context.ownerCleanupPath
            )},JSON.stringify({ownersDisposed:true,threadsDeleted:true}));}
          catch {fs.writeFileSync(${JSON.stringify(cleaned)},'failed');}
          process.exit(0);
        });
        fs.writeFileSync(${JSON.stringify(
          ready
        )},'ready');setInterval(()=>{},1000);
      `)
          );
          while (!existsSync(ready))
            await new Promise((yes) => setTimeout(yes, 10));
          controller.abort();
          await running.done;
          return {};
        },
      },
    }),
    /abort/i
  );
  assert.equal(readFileSync(cleaned, 'utf8'), 'ok');
  const capture = JSON.parse(
    readFileSync(join(evidenceDirectory, 'capture.json'), 'utf8')
  );
  assert.equal(capture.accepted, false);
  assert.deepEqual(
    capture.requests.map((q: { path: string; status: number }) => [
      q.path,
      q.status,
    ]),
    [['/cleanup', 200]]
  );
});

for (const behavior of ['failed deletion', 'ignored SIGTERM'] as const) {
  test(`installed owner ${behavior} retains inputs without a cleanup acknowledgement`, async (t) => {
    const temporaryParent = owned(t),
      controller = new AbortController();
    const ready = join(temporaryParent, 'ready'),
      deletion = join(temporaryParent, 'deletion');
    let temporary = '',
      pid = 0;
    await assert.rejects(
      runApprovalProvider({
        root,
        temporaryParent,
        signal: controller.signal,
        operations: {
          ...operations,
          providerCommand: async ({ port }) => server(port, true),
          exercise: async (context) => {
            temporary = context.temporary;
            const running = context.run(
              'installed session',
              node(`
          const fs=require('node:fs');
          process.on('SIGTERM', ${
            behavior === 'ignored SIGTERM'
              ? '()=>{}'
              : `async()=>{
            const r=await fetch(${JSON.stringify(
              context.url + '/threads/owned'
            )},{method:'DELETE'});
            fs.writeFileSync(${JSON.stringify(
              deletion
            )},String(r.status));process.exit(9);
          }`
          });
          fs.writeFileSync(${JSON.stringify(
            ready
          )},'ready');setInterval(()=>{},1000);
        `)
            );
            pid = running.pid;
            while (!existsSync(ready))
              await new Promise((yes) => setTimeout(yes, 10));
            controller.abort();
            await running.done;
            return {};
          },
        },
      }),
      /cleanup failed; temporary files retained/
    );
    assert.equal(existsSync(join(temporary, 'provider/uv.lock')), true);
    assert.throws(() => process.kill(-pid, 0), { code: 'ESRCH' });
    if (behavior === 'failed deletion')
      assert.equal(readFileSync(deletion, 'utf8'), '500');
  });
}

test('the provider target compiles and tests its host before the actual installed proof', () => {
  const project = JSON.parse(
    require('node:fs').readFileSync(
      join(root, 'examples/chat/native/react/project.json'),
      'utf8'
    )
  );
  const target = project.targets['provider-test'];
  assert.equal(target?.cache, false);
  assert.deepEqual(target?.dependsOn, []);
  assert.equal(target?.options.parallel, false);
  assert.deepEqual(target?.options.commands.slice(0, 3), [
    'node node_modules/typescript/bin/tsc -p examples/chat/native/tooling/tsconfig.approval-provider-host.json',
    'node --import tsx --test examples/chat/native/tooling/approval-provider.spec.ts',
    'node node_modules/tsx/dist/cli.mjs --tsconfig tsconfig.base.json examples/chat/native/tooling/approval-provider.ts',
  ]);
});

test('canonical package evidence requires the exact native React A2UI packages', (t) => {
  const temporary = owned(t);
  const consumer = join(temporary, 'consumer');
  const names = [
    'a2ui',
    'content',
    'core',
    'langgraph',
    'react',
    ...frameworkDependencies('react'),
  ].sort();
  for (const name of [
    ...names.map((name) => '@threadplane/' + name),
    'typescript',
    '@langchain/langgraph-sdk',
  ]) {
    const directory = join(consumer, 'node_modules', name);
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, 'package.json'),
      JSON.stringify({ name, version: '1.2.3' })
    );
    if (name.startsWith('@threadplane/'))
      writeFileSync(
        join(temporary, `threadplane-${name.slice(13)}-1.2.3.tgz`),
        name
      );
  }
  writeFileSync(join(consumer, 'package-lock.json'), '{}');
  const proof = collect(consumer, temporary);
  assert.equal(proof.profile, 'react-native-a2ui-langgraph');
  assert.deepEqual(Object.keys(proof.artifacts).sort(), names);
  assert.deepEqual(
    Object.keys(proof.tarballs).sort(),
    names.map((name) => `threadplane-${name}-1.2.3.tgz`)
  );
  assert.equal(proof.versions['@threadplane/a2ui'], '1.2.3');
  assert.equal(proof.versions['@threadplane/react'], '1.2.3');
  assert.match(proof.artifacts.a2ui['package.json'], /^[a-f0-9]{64}$/);
  for (const name of names) {
    const path = join(temporary, `threadplane-${name}-1.2.3.tgz`);
    rmSync(path);
    assert.throws(
      () => collect(consumer, temporary),
      /native React A2UI tarballs/
    );
    writeFileSync(path, '@threadplane/' + name);
  }
  const a2ui = join(consumer, 'node_modules/@threadplane/a2ui/package.json');
  writeFileSync(
    a2ui,
    JSON.stringify({
      name: '@threadplane/a2ui',
      version: '1.2.3',
      changed: true,
    })
  );
  assert.notEqual(
    collect(consumer, temporary).artifacts.a2ui['package.json'],
    proof.artifacts.a2ui['package.json']
  );
  writeFileSync(
    a2ui,
    JSON.stringify({ name: '@threadplane/angular', version: '1.2.3' })
  );
  assert.throws(() => collect(consumer, temporary), {
    code: 'ERR_ASSERTION',
    actual: '@threadplane/angular',
    expected: '@threadplane/a2ui',
  });
  writeFileSync(
    a2ui,
    JSON.stringify({ name: '@threadplane/a2ui', version: '1.2.3' })
  );
  const extra = join(temporary, 'threadplane-angular-1.2.3.tgz');
  writeFileSync(extra, 'extra');
  assert.throws(
    () => collect(consumer, temporary),
    /native React A2UI tarballs/
  );
  rmSync(join(temporary, 'threadplane-a2ui-1.2.3.tgz'));
  assert.throws(
    () => collect(consumer, temporary),
    /native React A2UI tarballs/
  );
});
