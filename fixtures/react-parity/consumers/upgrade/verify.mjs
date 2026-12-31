import assert from 'node:assert/strict';
import * as protocol from '@threadplane/a2ui';
import { createSession as agUi } from '@threadplane/ag-ui';
import { createSession as langGraph } from '@threadplane/langgraph';

const [framework, stage] = process.argv.slice(2);
const stable = stage === 'stable';
if (framework === 'angular') await import('@angular/compiler');
const { TripChat } = await import(`./out/${framework}.js`);
assert.equal(typeof TripChat, 'function');
const { negotiation } = await import('./out/contract.js');

const oldCatalog = 'https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json';
const currentCatalog = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';
const legacy = { supportedCatalogIds: [oldCatalog] };
const current = { '1.0': { supportedCatalogIds: [currentCatalog] } };
const oldKey = 'a2ui_client_capabilities';
const newKey = 'a2ui_renderer_capabilities';

// Capture the LangGraph run input and AG-UI POST body at the transport boundary.
const requests = [];
const graph = langGraph({
  ...negotiation,
  assistantId: 'trip',
  threadId: 'trip',
  transport: {
    async *stream(_assistantId, _threadId, input) {
      requests.push(input);
      yield { type: 'values', data: { messages: [{ type: 'ai', id: 'reply', content: 'Ready' }] } };
    },
  },
});
const agent = agUi({
  ...negotiation,
  threadId: 'trip',
  url: 'https://example.invalid/trip',
  fetch: async (_url, init) => {
    const { runId, threadId, state } = JSON.parse(init.body);
    requests.push(state);
    return new Response(
      ['RUN_STARTED', 'RUN_FINISHED']
        .map((type) => 'data: ' + JSON.stringify({ type, runId, threadId }) + '\n\n')
        .join(''),
      { headers: { 'Content-Type': 'text/event-stream' } }
    );
  },
});
try {
  for (const session of [graph, agent]) {
    assert.equal(await session.submit({ message: 'Book', state: { city: 'Portland' } }), 'success');
    assert.equal(requests.length, 1);
    const input = requests.shift();
    assert.equal(input.city, 'Portland');
    assert.deepEqual(input[stable ? oldKey : newKey], stable ? legacy : current);
    assert.ok(!((stable ? newKey : oldKey) in input));
  }
} finally {
  await Promise.all([graph.dispose(), agent.dispose()]);
}

// Keep the source data. The new producer regenerates the form from it.
const dataModel = { guest: 'Ada' };
const surfaceId = 'booking';
const encode = (frames) => frames.map((frame) => JSON.stringify(frame) + '\n').join('');
for (const version of ['v0.9', 'v0.9.1']) {
  const guest = { path: '/guest' };
  const checks = [
    { condition: { call: 'required', args: { value: guest } }, message: 'Enter a guest' },
  ];
  const frames = [
    { version, createSurface: { surfaceId, catalogId: oldCatalog } },
    {
      version,
      updateComponents: {
        surfaceId,
        components: [{ id: 'root', component: 'TextField', label: 'Guest', value: guest, checks }],
      },
    },
    { version, updateDataModel: { surfaceId, path: '/', value: dataModel } },
  ];
  const parser = protocol.createA2uiMessageParser();
  if (stable) {
    const parsed = parser.push(encode(frames));
    assert.deepEqual(parsed, frames);
    const [field] = parsed[1].updateComponents.components;
    assert.equal(protocol.resolveDynamic(field.value, parsed[2].updateDataModel.value), 'Ada');
    const registry = protocol.createA2uiFunctionRegistry();
    assert.equal(
      protocol.resolveDynamic(field.checks[0].condition, { guest: '' }, undefined, registry),
      false
    );
  } else {
    assert.ok(protocol.inspectA2ui(frames[0]).some((finding) => finding.path === '/version'));
    assert.throws(() => parser.push(encode(frames)));
    assert.equal(protocol.negotiateA2ui({ [version]: legacy }), undefined);
  }
}

const { custom } = await import('./out/trip.js');
assert.equal(custom.id, 'reply');
if (!stable) {
  assert.equal(custom.presentation.format, 'json-render');
  assert.equal(custom.presentation.surface, true);
  assert.equal(custom.presentation.copyText, custom.message.content);
  assert.equal(custom.presentation.parts.at(-1).type, 'json-render');
  assert.equal(typeof WeakRef, 'function');
  assert.equal(protocol.negotiateA2ui(negotiation.a2uiRendererCapabilities), '1.0');
  const sent = [];
  const runtime = protocol.createA2uiRuntime({ send: (frame) => sent.push(frame) });
  const guest = { '@path': '/guest' };
  const checks = [
    { condition: { '@call': 'required', args: { value: guest } }, message: 'Enter a guest' },
  ];
  const components = [
    { id: 'root', component: 'Column', children: ['guest', 'save'] },
    { id: 'guest', component: 'TextField', label: 'Guest', value: guest, '@checks': checks },
    {
      id: 'save',
      component: 'Button',
      child: 'title',
      '@checks': checks,
      action: { event: { name: 'saveGuest', userMessage: guest, context: { guest } } },
    },
    { id: 'title', component: 'Text', text: 'Save' },
  ];
  try {
    const frame = {
      version: '1.0',
      createSurface: { surfaceId, catalogId: protocol.basicCatalogId, components, dataModel },
    };
    const [parsed] = protocol.createA2uiMessageParser().push(encode([frame]));
    runtime.apply(parsed);
    const controls = () => runtime.surface(surfaceId).root.children;
    assert.equal(controls()[0].props.value, 'Ada');
    controls()[0].edit('');
    assert.equal(controls()[1].disabled, true);
    await controls()[1].press();
    assert.deepEqual(sent, []);
    controls()[0].edit('Grace');
    await controls()[1].press();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].version, '1.0');
    assert.equal(sent[0].action.name, 'saveGuest');
    assert.equal(sent[0].action.userMessage, 'Grace');
    assert.deepEqual(sent[0].action.context, { guest: 'Grace' });
  } finally {
    runtime.dispose();
  }
}
