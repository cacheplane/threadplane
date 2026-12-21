import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it, vi } from 'vitest';
import { createA2uiMessageParser, createA2uiRuntime, type A2uiNode, type Outbound } from '@threadplane/a2ui';
import {
  RenderSpec,
  type ReactRenderHandlers,
  type ReactRenderRegistry,
  type RenderSpecData,
} from '@threadplane/react/render';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Test-only: runs the example's own spec validator on the figure's spec; no production dependency.
import { dashboardSpec } from '../../../../../../../cockpit/ag-ui/json-render/react/src/dashboard-spec';
import { contractsScenario as s } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const schema = (name: string) => JSON.parse(read(`libs/a2ui/schemas/v1/${name}`));

const dashboardTools = read('cockpit/ag-ui/json-render/python/src/dashboard_tools.py');
const dashboardGraph = read('cockpit/ag-ui/json-render/python/src/graph.py');
const eventsGuide = read('apps/website/content/docs/react/render/guides/events.mdx');
// The post links the chat A2UI guide, whose example is cockpit/chat/a2ui; the
// AG-UI A2UI example serves the same graph. Check both.
const bookingGraphs = ['cockpit/chat/a2ui/python/src/graph.py', 'cockpit/ag-ui/a2ui/python/src/graph.py'];
const post = read('apps/website/content/blog/2026-08-26-json-render-vs-a2ui-choosing.mdx')
  .split('\n---\n')
  .slice(1)
  .join('\n---\n');

const ajvOutbound = new Ajv2020({ strict: false, validateFormats: false })
  .addSchema(schema('common_types.json'))
  .compile(schema('renderer_to_agent.json'));

describe('json-render vs A2UI figures scenario', () => {
  it('shows the on-time card the dashboard example returns', () => {
    expect(dashboardTools).toContain('"on_time_pct": 84.2');
    expect(dashboardTools).toContain('"on_time_delta": "+1.4%"');
    expect(dashboardTools).toContain(`"on_time":       {"value": f"{snap['on_time_pct']}%",      "delta": snap["on_time_delta"]}`);
    expect(s.jsonRender.state.on_time).toEqual({ value: '84.2%', delta: '+1.4%' });
    // emit_state copies the KPI tool's sections into graph state as they are.
    expect(dashboardGraph).toContain('updates.update(data)');
  });

  it("passes the dashboard example's own validator", () => {
    expect(dashboardSpec(s.jsonRender.spec)).toEqual(s.jsonRender.spec);
  });

  it('is a valid A2UI 1.0 stream against the vendored schemas', () => {
    const ajv = new Ajv2020({ strict: false, validateFormats: false });
    const common = schema('common_types.json');
    ajv.addSchema(common);
    const catalog = schema('catalog.json');
    // The catalog's relative common_types.json resolves beside its own $id.
    ajv.addSchema({ ...common, $id: new URL('common_types.json', catalog.$id).href });
    ajv.addSchema(catalog);
    const envelope = ajv.compile(schema('agent_to_renderer.json'));
    // The envelope checks the frame; the Basic catalog checks each component's props.
    const component = (c: { component: string }) =>
      ajv.validate({ $ref: `${catalog.$id}#/components/${c.component}` }, c);
    for (const message of s.a2ui.messages) {
      expect(envelope(message), JSON.stringify(envelope.errors)).toBe(true);
      if ('updateComponents' in message)
        for (const c of message.updateComponents.components)
          expect(component(c), `${c.id}: ${JSON.stringify(ajv.errors)}`).toBe(true);
    }
    expect(s.a2ui.catalogId).toBe(catalog.$id);
    // A misspelled prop fails, so the check above is not vacuous.
    expect(component({ id: 'label', component: 'Text', txt: 'On-time arrivals' } as never)).toBe(false);
  });

  it('parses as JSONL and renders the same card in the 1.0 runtime', () => {
    const parser = createA2uiMessageParser();
    const parsed = parser.push(s.a2ui.messages.map((m) => JSON.stringify(m)).join('\n') + '\n');
    expect(parsed).toEqual(s.a2ui.messages);
    const runtime = createA2uiRuntime();
    for (const message of parsed) runtime.apply(message);
    const flatten = (node: A2uiNode): A2uiNode[] => [node, ...node.children.flatMap(flatten)];
    const root = runtime.surface(s.a2ui.surfaceId)?.root;
    if (!root) throw Error('Expected the card to resolve');
    const texts = flatten(root)
      .filter((node) => node.type === 'Text')
      .map((node) => node.props['text']);
    expect(texts).toEqual([s.card.label, s.card.value, s.card.delta]);
    runtime.dispose();
    expect(s.a2ui.messageLabels).toEqual(s.a2ui.messages.map((m, i) => `Message ${i + 1} · ${Object.keys(m)[1]}`));
  });

  it("matches the render events guide's Save button", () => {
    expect(eventsGuide).toContain("action: 'saveTrip'");
    expect(eventsGuide).toContain("params: { destination: { $state: '/city' } }");
    expect(eventsGuide).toContain("onSuccess: { set: { '/status': 'Saved' } }");
    expect(eventsGuide).toContain("state: { city: 'Portland', status: 'Draft' }");
    expect(eventsGuide).toContain("emit?.('press', { source: 'editor' }, event)");
    expect(eventsGuide).toContain('Save trip');
  });

  it("runs the guide's spec: the press calls your handler and writes the status", () => {
    const { element, state, handlerParams, statusAfter, buttonLabel } = s.press.jsonRender;
    const saveTrip = vi.fn((params: Record<string, unknown>) => params['destination']);
    const handlers: ReactRenderHandlers = { saveTrip };
    const registry: ReactRenderRegistry = {
      Form: ({ children }) => createElement('section', null, children),
      Button: ({ emit }) =>
        createElement('button', { type: 'button', onClick: (event) => emit?.('press', { source: 'editor' }, event) }, buttonLabel),
      Status: ({ props }) => createElement('p', { role: 'status' }, String(props['text'])),
    };
    const spec = {
      root: 'form',
      state,
      elements: {
        form: { type: 'Form', props: {}, children: ['save', 'status'] },
        save: element,
        status: { type: 'Status', props: { text: { $state: '/status' } } },
      },
    } as unknown as RenderSpecData;
    render(createElement(RenderSpec, { spec, registry, handlers }));
    expect(screen.getByRole('status').textContent).toBe('Draft');
    fireEvent.click(screen.getByRole('button', { name: buttonLabel }));
    expect(saveTrip).toHaveBeenCalledTimes(1);
    expect(saveTrip.mock.calls[0][0]).toEqual(handlerParams);
    return vi.waitFor(() => expect(screen.getByRole('status').textContent).toBe(statusAfter));
  });

  it.each(bookingGraphs)("matches the A2UI example's Search flights button in %s", (path) => {
    const bookingGraph = read(path);
    expect(bookingGraph).toContain('_comp("submit", "Button", {"child": "submit_label", "variant": "primary",');
    expect(bookingGraph).toContain('"action": {"event": {"name": "bookingSubmit", "context": {');
    for (const key of ['origin', 'dest', 'date', 'passengers', 'fare_class'])
      expect(bookingGraph).toContain(`"${key}": {"@path": "/${key}"}`);
    expect(bookingGraph).toContain('"formId": "booking"');
    expect(bookingGraph).toContain('_comp("submit_label", "Text", {"text": "Search flights"})');
    expect(bookingGraph).toContain('surface_id="booking"');
    expect(bookingGraph).toContain('if _is_submit_event(last_content):\n        return Command(goto="search_flights")');
    expect(bookingGraph).toContain('surface_id="results"');
    // The form's picks are options the example offers.
    expect(bookingGraph).toContain('AIRPORT_CODES = ["LAX", "JFK", "SFO",');
    expect(bookingGraph).toContain('FARE_CLASSES = ["Economy",');
  });

  it('sends the action message the 1.0 runtime builds when the button is pressed', async () => {
    const { element, dataModel, message } = s.press.a2ui;
    const sent: Outbound[] = [];
    const runtime = createA2uiRuntime({ send: (frame) => sent.push(frame) });
    const surfaceId = message.action.surfaceId;
    runtime.apply({ version: '1.0', createSurface: { surfaceId, catalogId: s.a2ui.catalogId } });
    runtime.apply({
      version: '1.0',
      updateComponents: {
        surfaceId,
        components: [
          { id: 'root', component: 'Column', children: [element.id] },
          element,
          { id: 'submit_label', component: 'Text', text: s.press.a2ui.buttonLabel },
        ],
      },
    });
    runtime.apply({ version: '1.0', updateDataModel: { surfaceId, path: '/', value: dataModel } });
    const button = runtime.surface(surfaceId)?.root?.children[0];
    if (!button) throw Error('Expected the button to resolve');
    await button.press();
    expect(sent).toHaveLength(1);
    const [frame] = sent as [Outbound & { action: { timestamp: string } }];
    expect(ajvOutbound(frame), JSON.stringify(ajvOutbound.errors)).toBe(true);
    expect({ ...frame, action: { ...frame.action, timestamp: message.action.timestamp } }).toEqual(message);
    runtime.dispose();
  });

  it('matches the post', () => {
    expect(post).toContain('84.2%');
    expect(post).toContain('`bookingSubmit`');
    expect(post).toContain('`search_flights`');
    expect(post).toContain('`saveTrip`');
    expect(post).not.toContain('#1042');
  });
});
