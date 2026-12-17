// Run after building ag-ui and a2ui. This fixture uses an application-owned
// CUSTOM event and request state key. Neither is a standard AG-UI binding.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import Ajv from 'ajv/dist/2020.js';
import { parse } from 'yaml';
import { readdirSync } from 'node:fs';
import { packLocalArtifacts, runConsumer } from './verify-packages.mjs';

const root = resolve(import.meta.dirname, '../..');
const dir = mkdtempSync(join(tmpdir(), 'threadplane-v1-transport-'));
const read = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'));
const schema = (name) => read('libs/a2ui/schemas/v1/' + name + '.json');
const ajv = new Ajv({ strict: false, validateFormats: false }).addSchema(
  schema('common_types')
);
const inbound = ajv.compile(schema('agent_to_renderer'));
const outbound = ajv.compile(schema('renderer_to_agent'));

async function exercise() {
  const dependencies = packLocalArtifacts(root, dir, ['ag-ui', 'a2ui']);
  const lock = read('package-lock.json').packages;
  for (const name of ['@ag-ui/client', 'rxjs', '@a2ui/web_core'])
    dependencies[name] = lock['node_modules/' + name].version;
  dependencies['@a2ui/agent'] = '0.4.0';
  const manifest = join(dir, 'package.json');
  writeFileSync(
    manifest,
    JSON.stringify({ private: true, type: 'module', dependencies })
  );
  runConsumer(
    'npm',
    [
      'install',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--prefer-offline',
    ],
    dir
  );
  const load = (name) =>
    import(pathToFileURL(createRequire(manifest).resolve(name)));
  const { createSession } = await load('@threadplane/ag-ui');
  const { basicCatalogId, createA2uiRuntime } = await load(
    '@threadplane/a2ui/v1'
  );
  const {
    Catalog,
    AgentFunction,
    DirectJsonParser,
    RendererToAgentMessageProcessor,
  } = await load('@a2ui/agent');
  const { basicCatalog } = await load('@a2ui/web_core/v1_0');
  const parser = new DirectJsonParser([basicCatalog]);
  const scenarios = join(root, 'libs/a2ui/schemas/v1/e2e');
  for (const file of readdirSync(scenarios)) {
    for (const scenario of parse(readFileSync(join(scenarios, file), 'utf8'))) {
      for (const turn of scenario.turns) {
        const chunks = turn.modelChunks.direct_json.join('');
        const compiled = Array.from(
          chunks.matchAll(/<a2ui-json>([\s\S]*?)<\/a2ui-json>/g)
        ).flatMap((match) => parser.compile(match[1]));
        assert.deepEqual(
          compiled,
          turn.expectWire.flatMap((part) => part.a2ui ?? []),
          scenario.name
        );
      }
    }
  }
  const tools = Catalog.fromJson({
    catalogId: 'example.tools',
    protocolVersion: '1.0',
    components: {},
  }).copyWith({
    agentFunctions: [
      new AgentFunction({
        name: 'double',
        schema: {
          type: 'object',
          properties: { n: { type: 'number' } },
          required: ['n'],
        },
        returnType: 'number',
        handler: ({ n }) => n * 2,
      }),
    ],
  });
  const handled = [];
  const record = (message) => {
    handled.push(message);
  };
  const agent = new RendererToAgentMessageProcessor({
    catalogs: [basicCatalog, tools],
    onAction: record,
    onError: record,
    onRendererFunctionResponse: record,
  });
  const surfaceId = 's';
  const rule = {
    catalogId: 'example.tools',
    name: 'double',
    allowedCallers: 'rendererOrAgent',
    acceptArgs: (args) => typeof args.n === 'number',
    acceptResult: Number.isFinite,
    run: ({ n }) => n * 2,
  };
  const callFunction = {
    catalogId: rule.catalogId,
    '@call': rule.name,
    args: { n: 3 },
  };
  const messages = [];
  const received = [];
  const runtime = createA2uiRuntime({
    agentFunctions: [rule],
    rendererFunctions: [rule],
    send: (frame) => messages.push(frame),
  });
  const produce = async (frame) => {
    if (frame) {
      const result = await agent.processMessage(frame);
      assert.equal(result.handled, true);
      if (frame.callAgentFunction) return result.replies[0];
    }
    if (!frame)
      return {
        createSurface: {
          surfaceId,
          catalogId: basicCatalogId,
          components: [
            {
              id: 'root',
              component: 'Button',
              child: 'title',
              action: {
                event: {
                  name: 'submit',
                  context: { guest: { '@path': '/guest' } },
                },
              },
            },
            { id: 'title', component: 'Text', text: 'Save' },
          ],
          dataModel: { guest: 'Ada' },
        },
      };
    if (frame.action)
      return {
        updateComponents: {
          surfaceId,
          components: [{ id: 'root', component: 'TextField' }],
        },
      };
    if (frame.error)
      return {
        callRendererFunction: {
          surfaceId,
          functionCallId: 'renderer_1',
          callFunction,
        },
      };
  };
  const session = createSession({
    url: 'https://example.invalid/fixture',
    threadId: 't',
    fetch: async (_url, init) => {
      const { runId, threadId, state } = JSON.parse(init.body);
      const ids = { runId, threadId };
      const frame = state?.a2uiV1;
      if (frame) received.push(frame);
      const reply = await produce(frame);
      const response = frame
        ? reply
        : parser.compile(JSON.stringify([{ version: '1.0', ...reply }]))[0];
      const events = [{ type: 'RUN_STARTED', ...ids }];
      if (response)
        events.push({
          type: 'CUSTOM',
          name: 'a2ui-v1',
          value: { version: '1.0', ...response },
        });
      events.push({ type: 'RUN_FINISHED', ...ids });
      return new Response(
        events.map((e) => 'data: ' + JSON.stringify(e) + '\n\n').join(''),
        { headers: { 'content-type': 'text/event-stream' } }
      );
    },
  });
  const incoming = [];
  const off = session.onCustomEvent((event) => {
    if (event.name === 'a2ui-v1') incoming.push(event.data);
  });
  const submit = async (frame) => {
    const input = frame
      ? { message: 'reply', state: { a2uiV1: frame } }
      : 'start';
    assert.equal(await session.submit(input), 'success');
    for (const message of incoming.splice(0)) {
      assert(inbound(message), JSON.stringify(inbound.errors));
      runtime.apply(message);
    }
  };
  const flush = async (key) => {
    const frame = messages.shift();
    assert(frame?.[key], key);
    assert(outbound(frame), JSON.stringify(outbound.errors));
    await submit(frame);
  };
  try {
    await submit();
    await runtime.surface(surfaceId).root.press();
    await assert.rejects(flush('action'), /VALIDATION_FAILED/);
    assert.deepEqual(received[0].action.context, { guest: 'Ada' });
    await flush('error');
    await flush('rendererFunctionResponse');
    assert.deepEqual(received[2].rendererFunctionResponse, {
      functionCallId: 'renderer_1',
      value: 6,
    });
    const result = runtime.callAgent(surfaceId, callFunction);
    await flush('callAgentFunction');
    assert.equal(await result, 6);
    assert.equal(received.length, 4);
    assert.deepEqual(handled, received.slice(0, 3));
    assert.deepEqual(messages, []);
    console.log(
      'Packed AG-UI 1.0 fixture passed five local turns with action, validation error and both RPC directions.'
    );
  } finally {
    off();
    runtime.dispose();
    await session.dispose();
  }
}
try {
  await exercise();
} finally {
  rmSync(dir, { recursive: true, force: true });
}
