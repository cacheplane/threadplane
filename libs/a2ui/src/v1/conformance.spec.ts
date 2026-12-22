import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import Ajv from 'ajv/dist/2020.js';
import { basicDefinitions } from './basic.js';
import { it, expect, describe } from 'vitest';
import {
  createA2uiRuntime,
  basicCatalogId,
  type Inbound,
  type A2uiNode,
} from './index.js';

const fixture = (file: string) =>
  readFileSync(join(__dirname, '../../schemas/v1', file), 'utf8');
const json = (file: string) => JSON.parse(fixture(file + '.json'));
const ajv = new Ajv({ strict: false, validateFormats: false }).addSchema(
  json('common_types')
);
const inbound = ajv.compile(json('agent_to_renderer'));
const outbound = ajv.compile(json('renderer_to_agent'));
const model = ajv.compile(json('renderer_data_model'));
const examples: Record<string, Inbound[]> = json('examples');
const catalog = json('catalog');
it('keeps all Basic schemas aligned with the upstream catalog', () => {
  const { components, $defs } = catalog;
  const projection = JSON.stringify(
    { components, $defs, functions: { length: catalog.functions.length } },
    (key, value) =>
      key === 'description' && typeof value === 'string' ? undefined : value
  );
  expect(basicDefinitions).toEqual(JSON.parse(projection));
  expect(Object.keys(examples)).toHaveLength(43);
});
function flatten(node: A2uiNode | undefined): A2uiNode[] {
  if (!node) throw Error('Expected a resolved root');
  return [node, ...node.children.flatMap(flatten)];
}
// Reproduce the failing length and coercion cases from core/functions.yaml
// and core/node_resolution.yaml at the public 1.0 boundary. The latter
// harness uses legacy path syntax internally.
describe('Basic SDK compatibility', () => {
  it.each([
    ['array_binding_valid', ['A', 'B'], true],
    ['array_binding_empty', [], false],
    ['array_binding_too_short', ['A'], false],
    ['array_binding_too_long', ['A', 'B', 'C', 'D'], false],
    ['literal_array_valid', ['A', 'B'], true],
  ] as const)(
    'test_evaluate_function_v10_length_%s',
    async (name, choices, valid) => {
      const sent: unknown[] = [];
      const runtime = createA2uiRuntime({ send: (frame) => sent.push(frame) });
      const value =
        name === 'literal_array_valid' ? choices : { '@path': '/form/choices' };
      const result = { '@call': 'length', args: { value, min: 2, max: 3 } };
      runtime.apply({
        version: '1.0',
        createSurface: {
          surfaceId: 's',
          catalogId: basicCatalogId,
          dataModel: { form: { choices } },
          components: [
            {
              id: 'root',
              component: 'Button',
              child: 'label',
              action: { event: { name: 'check', context: { result } } },
            },
            { id: 'label', component: 'Text', text: 'Check' },
          ],
        },
      });
      await runtime.surface('s')?.root?.press();
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({
        action: { context: { result: { valid } } },
      });
      runtime.dispose();
    }
  );
  it.each([
    ['objects_and_arrays', [{ a: 1 }, [1, 2]], ['{"a":1}', '[1,2]']],
    [
      'numeric_edge_cases',
      [100, -0, 1e21, 1e-7, 2.5e-6, 0.30000000000000004],
      ['100', '0', '1e+21', '1e-7', '0.0000025', '0.30000000000000004'],
    ],
  ] as const)('dynamic_string_coercion_%s', (_, values, expected) => {
    const runtime = createA2uiRuntime();
    const texts = values.map((_, i) => ({
      id: 't' + i,
      component: 'Text',
      text: { '@path': '/values/' + i },
    }));
    runtime.apply({
      version: '1.0',
      createSurface: {
        surfaceId: 's',
        catalogId: basicCatalogId,
        dataModel: { values },
        components: [
          { id: 'root', component: 'Column', children: texts.map((t) => t.id) },
          ...texts,
        ],
      },
    });
    expect(
      runtime.surface('s')?.root?.children.map((n) => n.props['text'])
    ).toEqual(expected);
    runtime.dispose();
  });
});
describe('Basic v1 examples', () => {
  for (const [name, frames] of Object.entries(examples)) {
    it(name, async () => {
      const sent: unknown[] = [];
      const runtime = createA2uiRuntime({
        allowDataModel: true,
        send: (msg) => sent.push(msg),
      });
      for (const frame of frames) {
        expect(inbound(frame), JSON.stringify(inbound.errors)).toBe(true);
        runtime.apply(frame);
      }
      const first = frames[0];
      if (!('createSurface' in first)) throw Error('Expected create');
      const root = runtime.surface(first.createSurface.surfaceId)?.root;
      expect(root?.id).toBe('root');
      const nodes = flatten(root);
      for (const node of nodes) {
        expect(Object.hasOwn(catalog.components, node.type)).toBe(true);
        expect(JSON.stringify(node.props)).not.toMatch(/"@(call|path)":/);
      }
      const shared = runtime.metadata().a2uiRendererDataModel;
      if (shared) expect(model(shared)).toBe(true);
      if (name === 'login-form.json') {
        const email = nodes.find((n) => n.id === 'email_field');
        const password = nodes.find(
          (n) => n.type === 'TextField' && n.id !== 'email_field'
        );
        if (!email || !password) throw Error('Missing login fields');
        email.edit('test@example.org');
        password.edit('12345678');
        const button = flatten(
          runtime.surface(first.createSurface.surfaceId)?.root
        ).find((n) => n.id === 'login_btn');
        if (!button) throw Error('Missing login button');
        await button.press();
        expect(sent[0]).toMatchObject({
          version: '1.0',
          action: { context: { email: 'test@example.org' } },
        });
      }
      for (const message of sent)
        expect(outbound(message), JSON.stringify(outbound.errors)).toBe(true);
      runtime.dispose();
    });
  }
});

function expectedWire(key: string, value: unknown) {
  if (
    value &&
    typeof value === 'object' &&
    '$match' in value &&
    value.$match === 'any'
  )
    return expect.anything();
  return value;
}
function matchTree(
  actual: A2uiNode | undefined,
  expected: Record<string, unknown> | null
) {
  if (!expected) {
    expect(actual).toBeUndefined();
    return;
  }
  if (!actual) throw Error('Missing expected node ' + expected['id']);
  const props = {
    ...actual.props,
    state: actual.state,
    occupiesLayout: actual.occupiesLayout,
  } as Record<string, unknown>;
  if (actual.type === 'Text' && /^h[1-5]$/.test(String(props['variant'])))
    props['text'] =
      '#'.repeat(Number(String(props['variant'])[1])) + ' ' + props['text'];
  const { children, ...fields } = expected;
  expect({ id: actual.id, type: actual.type, ...props }).toMatchObject(fields);
  if (Array.isArray(children)) {
    expect(actual.children).toHaveLength(children.length);
    children.forEach((child, i) => matchTree(actual.children[i], child));
  }
}
describe('upstream native adapter projection', () => {
  // Browser-only gestures, host functions and permissive fixtures have
  // different contracts. Check the resolved trees and models here.
  const projections = new Set([
    'tree_hierarchy_declared_order',
    'single_message_v10_surface_render',
    'progressive_arrival_placeholder_upgrade_in_place',
    'dynamic_repeater_list_insert_delete_reorder_and_index',
    'two_way_binding_control_write_updates_dependents',
    'multi_catalog_mixed_surface_rendering',
    'validation_results_error_disables_warning_allows',
    'teardown_unmount_releases_subscriptions',
    'delete_surface_unmounts_view',
    'type_change_under_same_id_resets_view_state',
    'removed_components_release_subscriptions',
    'two_way_binding_inputs_checkbox_choice_slider_datetime',
    'media_components_bind_url_and_name',
    'divider_and_slider_datetime_render',
    'fallback_states_unknown_type_and_cyclic_diagnostics',
    'v10_theme_dropped_in_permissive_mode_renders_like_none',
  ]);
  for (const test of parse(fixture('adapter_conformance.yaml'))) {
    if (!projections.has(test.name)) continue;
    it(test.name, () => {
      const sent: unknown[] = [];
      const runtime = createA2uiRuntime({
        catalogs: test.catalogs,
        strictMode: test.strictMode,
        renderFallbacks:
          test.name === 'fallback_states_unknown_type_and_cyclic_diagnostics',
        send: (frame) => sent.push(frame),
        allowDataModel: true,
      });
      const id = 'adapter_surface';
      const root = () => runtime.surface(id)?.root;
      try {
        for (const step of test.steps) {
          const before = root();
          if (step.op === 'process_messages')
            step.messages.forEach((frame: unknown) => runtime.apply(frame));
          else if (step.op === 'user_input') {
            const field = flatten(before).find(
              (item) => item.id === step.targetNode
            );
            if (!field?.editable) throw Error('Missing editable control');
            field.edit(step.inputValue);
          } else if (step.op === 'unmount_surface') runtime.dispose();
          else throw Error('Unsupported fixture operation');
          if (step.expectViewTree) matchTree(root(), step.expectViewTree);
          if (step.expectOutbound)
            expect(sent.splice(0)).toEqual(
              JSON.parse(JSON.stringify(step.expectOutbound), expectedWire)
            );
          if (step.expectDataModel)
            expect(runtime.model(id)).toEqual(step.expectDataModel);
          if (step.expectSameViewIdentity) {
            expect(root()?.key).toBe(before?.key);
            if (step.expectSameViewIdentity.includes('root/children/0'))
              expect(root()?.children[0].key).toBe(before?.children[0].key);
          }
          if (step.expectNewViewIdentity)
            expect(root()?.children[0].type).not.toBe(before?.children[0].type);
          if (step.expectSurfaceRemoved || step.op === 'unmount_surface')
            expect(runtime.surface(id)).toBeUndefined();
          for (const removed of step.expectDisposedNodes ?? [])
            expect(flatten(root()).some((n) => n.id === removed)).toBe(false);
        }
      } finally {
        runtime.dispose();
      }
    });
  }
});
describe('upstream 1.0 e2e renderer turns', () => {
  for (const file of readdirSync(join(__dirname, '../../schemas/v1/e2e'))) {
    for (const scenario of parse(fixture('e2e/' + file)))
      it(scenario.name, async () => {
        const sent: unknown[] = [];
        const runtime = createA2uiRuntime({
          allowDataModel: true,
          send: (m) => sent.push(m),
        });
        try {
          for (const turn of scenario.turns) {
            for (const part of turn.expectWire)
              for (const frame of part.a2ui ?? []) {
                expect(inbound(frame)).toBe(true);
                if (
                  turn.expectOutbound?.some((m: { error?: unknown }) => m.error)
                )
                  expect(() => runtime.apply(frame)).toThrow();
                else runtime.apply(frame);
              }
            for (const id of Object.keys(turn.expectViewTree))
              matchTree(runtime.surface(id)?.root, turn.expectViewTree[id]);
            for (const op of turn.uiOps ?? []) {
              const target = flatten(runtime.surface(op.surfaceId)?.root).find(
                (n) => n.id === op.targetNode
              );
              if (!target) throw Error('Missing target ' + op.targetNode);
              if (op.op === 'user_input') target.edit(op.inputValue);
              else {
                expect(op.op).toBe('user_gesture');
                await target.press();
              }
            }
            for (const id of Object.keys(turn.expectDataModel ?? {}))
              expect(runtime.model(id)).toEqual(turn.expectDataModel[id]);
            for (const message of sent)
              expect(outbound(message), JSON.stringify(outbound.errors)).toBe(
                true
              );
            expect(sent.splice(0)).toEqual(
              JSON.parse(
                JSON.stringify(turn.expectOutbound ?? []),
                expectedWire
              )
            );
          }
        } finally {
          runtime.dispose();
        }
      });
  }
});
function aliases(key: string, value: unknown) {
  return (key === 'catalogId' || key === '@catalogId') &&
    (value === 'basic' || value === 'test-catalog-v10')
    ? basicCatalogId
    : value;
}
for (const suite of ['data_deletion', 'data_model_pointers']) {
  describe('upstream ' + suite, () => {
    for (const test of parse(fixture(suite + '.yaml'))) {
      it(test.name, () => {
        const runtime = createA2uiRuntime();
        for (const step of test.steps) {
          const apply = () =>
            step.payload.forEach((frame: unknown) =>
              runtime.apply(JSON.parse(JSON.stringify(frame, aliases)))
            );
          if (step.expectError) {
            const before = runtime.model('s1');
            expect(apply).toThrow();
            expect(runtime.model('s1')).toEqual(before);
          } else apply();
        }
        if (test.expect)
          expect(runtime.model('s1')).toEqual(
            test.expect.surfaces.s1.dataModel
          );
        runtime.dispose();
      });
    }
  });
}
describe('upstream processor acceptance, existence and data', () => {
  for (const test of parse(fixture('message_processor_v1_0.yaml'))) {
    if (test.name.startsWith('test_expanded_node_limit_')) {
      for (const renderFallbacks of [false, true]) {
        it(`${test.name} (fallbacks ${renderFallbacks})`, () => {
          const runtime = createA2uiRuntime({ renderFallbacks });
          try {
            expect(test.steps).toHaveLength(1);
            const [step] = test.steps;
            expect(step.messages).toHaveLength(2);
            const [create, update] = JSON.parse(
              JSON.stringify(step.messages, aliases)
            );
            runtime.apply(create);
            const id = create.createSurface.surfaceId;
            if (step.expectError) {
              expect(() => runtime.apply(update)).toThrow(
                step.expectError.rendererError.error.code
              );
              expect(runtime.surface(id)?.root).toBeUndefined();
            } else {
              runtime.apply(update);
              expect(step.expect.surfaces[id].exists).toBe(true);
              expect(runtime.surface(id)?.root).toBeDefined();
            }
          } finally {
            runtime.dispose();
          }
        });
      }
      continue;
    }
    // A fixed Basic-only, incremental single-frame session cannot execute
    // multi-protocol, custom-catalog, wrapper or configurable validation cases.
    if (
      test.action !== 'process_messages' ||
      test.protocolVersion !== '1.0' ||
      test.catalogs ||
      test.steps ||
      !test.messages ||
      test.name.includes('wrapper') ||
      test.name.includes('undeclared_function_without_strict')
    )
      continue;
    it(test.name, () => {
      const runtime = createA2uiRuntime({ allowDataModel: true });
      const messages = JSON.parse(JSON.stringify(test.messages, aliases));
      const apply = () =>
        messages.forEach((frame: unknown) => runtime.apply(frame));
      if (test.expectError) {
        expect(() =>
          messages
            .slice(0, -1)
            .forEach((frame: unknown) => runtime.apply(frame))
        ).not.toThrow();
        expect(() => runtime.apply(messages.at(-1))).toThrow();
      } else {
        apply();
        for (const id of Object.keys(test.expect.surfaces)) {
          const expected = test.expect.surfaces[id];
          expect(!!runtime.surface(id)).toBe(expected.exists ?? true);
          if (expected.dataModel)
            expect(runtime.model(id)).toEqual(expected.dataModel);
        }
      }
      runtime.dispose();
    });
  }
});
