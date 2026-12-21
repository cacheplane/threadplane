import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it, vi } from 'vitest';
import {
  createA2uiMessageParser,
  resolveDynamic,
  type A2uiComponent,
  type A2uiSurface,
} from '@threadplane/a2ui';
import {
  RenderSpec,
  type ReactRenderHandlers,
  type ReactRenderRegistry,
  type RenderSpecData,
} from '@threadplane/react/render';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Test-only: runs the example's own spec validator on the figure's spec; no production dependency.
import { dashboardSpec } from '../../../../../../../cockpit/ag-ui/json-render/react/src/dashboard-spec';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Test-only: builds the action message with the renderer's own function; no production dependency.
import { buildA2uiActionMessage } from '../../../../../../../libs/angular/a2ui/src/build-action-message';
import { contractsScenario as s } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const schema = (name: string) => JSON.parse(read(`libs/a2ui/schemas/${name}`));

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

  it('is a valid A2UI v0.9 stream against the vendored schemas', () => {
    const ajv = new Ajv2020({ strict: false });
    ajv.addSchema(schema('common_types.json'));
    // The envelope schema names its catalog `catalog.json`; the basic catalog
    // stands in for it, as it does for the example.
    const catalog = schema('basic-catalog.json');
    ajv.addSchema(catalog);
    ajv.addSchema({ ...catalog, $id: 'https://a2ui.org/specification/v0_9/catalog.json' });
    const validate = ajv.compile(schema('server_to_client.json'));
    for (const message of s.a2ui.messages) {
      expect(validate(message), JSON.stringify(validate.errors)).toBe(true);
    }
    // A misspelled prop fails, so the check above is not vacuous.
    const broken = structuredClone(s.a2ui.messages[1]) as { updateComponents: { components: object[] } };
    broken.updateComponents.components[2] = { id: 'label', component: 'Text', txt: 'On-time arrivals' };
    expect(validate(broken)).toBe(false);
  });

  it('parses as JSONL and resolves to the same card', () => {
    const parser = createA2uiMessageParser();
    const parsed = parser.push(s.a2ui.messages.map((m) => JSON.stringify(m)).join('\n') + '\n');
    expect(parsed).toEqual(s.a2ui.messages);
    const [, components, data] = s.a2ui.messages;
    const model = data.updateDataModel.value as Record<string, unknown>;
    const texts = components.updateComponents.components
      .filter((c) => c.component === 'Text')
      .map((c) => resolveDynamic((c as { text: unknown }).text as never, model));
    expect(texts).toEqual([s.card.label, s.card.value, s.card.delta]);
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
      expect(bookingGraph).toContain(`"${key}": {"path": "/${key}"}`);
    expect(bookingGraph).toContain('"formId": "booking"');
    expect(bookingGraph).toContain('_comp("submit_label", "Text", {"text": "Search flights"})');
    expect(bookingGraph).toContain('surface_id="booking"');
    expect(bookingGraph).toContain('if _is_submit_event(last_content):\n        return Command(goto="search_flights")');
    expect(bookingGraph).toContain('surface_id="results"');
    // The form's picks are options the example offers.
    expect(bookingGraph).toContain('AIRPORT_CODES = ["LAX", "JFK", "SFO",');
    expect(bookingGraph).toContain('FARE_CLASSES = ["Economy",');
  });

  it("builds the action message with the renderer's own function", () => {
    const { element, dataModel, message } = s.press.a2ui;
    const surface: A2uiSurface = {
      surfaceId: 'booking',
      catalogId: s.a2ui.catalogId,
      components: new Map<string, A2uiComponent>([
        ['submit', element as unknown as A2uiComponent],
        ['submit_label', { id: 'submit_label', component: 'Text', text: 'Search flights' } as A2uiComponent],
      ]),
      dataModel: { ...dataModel },
    };
    const context = Object.fromEntries(
      Object.entries(element.action.event.context).map(([key, value]) => [key, resolveDynamic(value as never, dataModel)]),
    );
    const built = buildA2uiActionMessage(
      { name: element.action.event.name, sourceComponentId: element.id, context },
      surface,
    );
    expect({ ...built, action: { ...built.action, timestamp: message.action.timestamp } }).toEqual(message);
  });

  it('matches the post', () => {
    expect(post).toContain('84.2%');
    expect(post).toContain('`bookingSubmit`');
    expect(post).toContain('`search_flights`');
    expect(post).toContain('`saveTrip`');
    expect(post).not.toContain('#1042');
  });
});
