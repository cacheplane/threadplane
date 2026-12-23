import { A2UI_BASIC_CATALOG_ID, inspectA2uiMessage } from '@threadplane/a2ui';
import { describe, expect, it } from 'vitest';
import { findSurface, surfaceComponents, validateSurface, type Surface } from './genui-eval';

// Offline checks of the surface helpers. No agent, no model, no judge.

const a2ui = (...messages: object[]): Surface => ({
  kind: 'a2ui',
  text: ['---a2ui_JSON---', ...messages.map((m) => JSON.stringify(m))].join('\n'),
});
const create = (surfaceId = 's', components?: object[], catalogId = A2UI_BASIC_CATALOG_ID) => ({
  version: '1.0',
  createSurface: { surfaceId, catalogId, ...(components && { components }) },
});
const update = (components: object[], surfaceId = 's') => ({
  version: '1.0',
  updateComponents: { surfaceId, components },
});
const jsonRender = (spec: object): Surface => ({
  kind: 'json-render',
  text: JSON.stringify(spec),
});

const FORM = [
  { id: 'root', component: 'Column', children: ['email', 'send'] },
  { id: 'email', component: 'TextField', label: 'Email', value: { '@path': '/email' } },
  { id: 'send', component: 'Button', child: 'sendLabel', action: { event: { name: 'send' } } },
  { id: 'sendLabel', component: 'Text', text: 'Send' },
];
const without = (id: string, field: string) =>
  FORM.map((c) => (c.id === id ? Object.fromEntries(Object.entries(c).filter(([k]) => k !== field)) : c));

describe('findSurface', () => {
  const delivery = { generation: 'g', phase: 'complete', outcome: 'success' } as const;
  const reply = (content: string) => ({
    messages: [
      { id: 'u', role: 'user' as const, content: 'Build a form', delivery },
      { id: 'a', role: 'assistant' as const, content, delivery },
    ],
    toolCalls: [],
  });
  const { text } = a2ui(create(), update(FORM));

  it('finds a reply that starts with the marker', () => {
    expect(findSurface(reply(`\n${text}`))).toEqual({ kind: 'a2ui', text });
  });

  it('does not take a reply without the marker for an A2UI surface', () => {
    const unmarked = text.slice(text.indexOf('\n') + 1);
    // The inspector alone would pass this reply, and the chat would not draw it.
    expect(inspectA2uiMessage(unmarked)).toEqual([]);
    expect(findSurface(reply(unmarked))?.kind).not.toBe('a2ui');
    expect(findSurface(reply(`Here it is:\n${text}`))).toBeUndefined();
  });
});

describe('validateSurface on an A2UI surface', () => {
  it('passes a created surface whose components are attached to the root', () => {
    expect(validateSurface(a2ui(create(), update(FORM)))).toEqual([]);
  });

  it('reports text without the marker', () => {
    const { text } = a2ui(create(), update(FORM));
    expect(validateSurface({ kind: 'a2ui', text: text.slice(text.indexOf('\n') + 1) })).toEqual([
      'does not start with ---a2ui_JSON---',
    ]);
  });

  it('reports a child that is not defined', () => {
    const surface = a2ui(create(), update(FORM.filter((c) => c.id !== 'email')));
    expect(validateSurface(surface)).toEqual([
      'warning UNDEFINED_CHILD · surface s · "root" refers to "email", which no message defines.',
    ]);
  });

  it('reports a component that is not attached to the root', () => {
    const phone = { id: 'phone', component: 'TextField', label: 'Phone', value: '' };
    expect(validateSurface(a2ui(create(), update([...FORM, phone])))).toEqual([
      'warning UNATTACHED_COMPONENT · surface s · "phone" is not attached to "root", so it is never drawn.',
    ]);
  });

  it('reports a type outside the catalog', () => {
    const surface = a2ui(
      create(),
      update([
        { id: 'root', component: 'Column', children: ['chart'] },
        { id: 'chart', component: 'LineChart' },
      ])
    );
    expect(validateSurface(surface)).toEqual([
      expect.stringMatching(/^error VALIDATION_FAILED · line 2 · .*'LineChart' not found in catalog/),
    ]);
  });

  it.each([
    ['a field without a value', without('email', 'value'), /TextField.*email.*value/],
    ['a button without an action', without('send', 'action'), /Button.*send.*action/],
    ['a prop the catalog does not have', FORM.map((c) => ({ ...c, hint: 'x' })), /hint/],
  ])('reports %s', (_name, components, fix) => {
    const problems = validateSurface(a2ui(create(), update(components)));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^error VALIDATION_FAILED · line 2 · surface s · /);
    expect(problems[0]).toMatch(fix);
  });

  it('reports a component that contains itself', () => {
    const surface = a2ui(create(), update([{ id: 'root', component: 'Column', children: ['root'] }]));
    expect(validateSurface(surface)).toEqual([
      expect.stringMatching(/^error RECURSION_LIMIT_EXCEEDED · line 2 · /),
    ]);
  });

  // The two cases that inspectA2uiMessage documents as its limits.
  it('reports the undefined child of a list that is still empty', () => {
    const surface = a2ui(
      create(),
      update([{ id: 'root', component: 'List', children: { path: '/items', componentId: 'row' } }])
    );
    expect(inspectA2uiMessage(surface.text)).toEqual([]);
    expect(validateSurface(surface)).toEqual(['root: child row is not defined']);
  });

  it('reports a loose component whose id is also ordinary text', () => {
    const surface = a2ui(
      create(),
      update([
        { id: 'root', component: 'Icon', name: 'search' },
        { id: 'search', component: 'TextField', label: 'Search', value: '' },
      ])
    );
    expect(inspectA2uiMessage(surface.text)).toEqual([]);
    expect(validateSurface(surface)).toEqual(['search: not attached to the root']);
  });

  it('accepts a catalog that your app registers, and no other', () => {
    const catalogId = 'example.stats';
    const catalog = {
      catalogId,
      protocolVersion: '1.0',
      components: {
        stat_card: { type: 'object', properties: { component: { const: 'stat_card' } }, required: ['component'] },
      },
    };
    const surface = a2ui(create('s', [{ id: 'root', component: 'stat_card' }], catalogId));
    expect(validateSurface(surface, { runtime: { catalogs: [catalog] } })).toEqual([]);
    expect(validateSurface(surface)).toEqual([
      expect.stringMatching(/^error CATALOG_NOT_FOUND · line 1 · /),
    ]);
  });

  it('reads the surface with the options your app gives the runtime', () => {
    const { version, createSurface } = create('s', FORM);
    const surface = a2ui({ version, createSurface: { ...createSurface, theme: { primaryColor: '#000' } } });
    const rules = { runtime: { strictMode: false } };
    expect(validateSurface(surface, rules)).toEqual([]);
    expect(surfaceComponents(surface, rules)).toHaveLength(4);
    expect(validateSurface(surface)).toEqual([expect.stringMatching(/^error INVALID_FRAME · line 1 · /)]);
  });

  it('reports the line the reader stopped at', () => {
    const surface = a2ui(create(), update(FORM));
    expect(validateSurface({ ...surface, text: `${surface.text}\n{"updateComponents":` })).toEqual([
      'error INVALID_FRAME · line 3 · The line is not valid JSON.',
    ]);
  });

  it('rejects a message without the 1.0 version', () => {
    const unversioned = { createSurface: { surfaceId: 's' } };
    expect(validateSurface(a2ui(unversioned, update(FORM)))).toEqual([
      expect.stringMatching(/^error INVALID_FRAME · line 1 · surface s · /),
    ]);
  });

  it('reads components sent with createSurface', () => {
    expect(validateSurface(a2ui(create('s', FORM)))).toEqual([]);
  });

  it('counts a component once when a later message updates it', () => {
    const surface = a2ui(
      create(),
      update(FORM),
      update([{ id: 'email', component: 'TextField', label: 'Work email', value: { '@path': '/email' } }])
    );
    expect(validateSurface(surface)).toEqual([]);
    expect(surfaceComponents(surface).filter((c) => c.type === 'TextField')).toHaveLength(1);
  });

  it('rejects a surface that was created but has no root', () => {
    expect(validateSurface(a2ui(create()))).toEqual([
      expect.stringMatching(/^error NO_ROOT · surface s · /),
    ]);
  });

  it('rejects components for a surface that was never created', () => {
    expect(validateSurface(a2ui(update(FORM)))).toEqual([
      expect.stringMatching(/^error INTEGRITY_ERROR · line 1 · surface s · /),
    ]);
  });

  it('drops a deleted surface', () => {
    const surface = a2ui(create(), update(FORM), { version: '1.0', deleteSurface: { surfaceId: 's' } });
    expect(surfaceComponents(surface)).toEqual([]);
    expect(validateSurface(surface)).toEqual([expect.stringMatching(/^error NO_SURFACE · /)]);
  });

  it('checks each surface on its own', () => {
    const surface = a2ui(
      create('a'),
      update(FORM, 'a'),
      create('b'),
      update([{ id: 'label', component: 'Text', text: 'Hi' }], 'b')
    );
    expect(validateSurface(surface)).toEqual([
      expect.stringMatching(/^error NO_ROOT · surface b · /),
    ]);
    expect(surfaceComponents(surface)).toHaveLength(5);
  });
});

describe('validateSurface on a json-render spec', () => {
  it('passes a spec whose root names an element', () => {
    const spec = {
      root: 'form',
      elements: {
        form: { type: 'Column', children: ['email'] },
        email: { type: 'TextField', props: { label: 'Email' } },
      },
    };
    expect(validateSurface(jsonRender(spec))).toEqual([]);
  });

  it('reports a child that is not defined, a type outside the catalog and a loose element', () => {
    const spec = {
      root: 'form',
      elements: {
        form: { type: 'Column', children: ['missing'] },
        chart: { type: 'LineChart' },
      },
    };
    expect(validateSurface(jsonRender(spec))).toEqual([
      'chart: LineChart is not in the catalog',
      'root: child missing is not defined',
      'chart: not attached to the root',
    ]);
  });

  it('accepts the catalog you pass', () => {
    const spec = { root: 'card', elements: { card: { type: 'stat_card' } } };
    expect(validateSurface(jsonRender(spec), { catalog: new Set(['stat_card']) })).toEqual([]);
  });

  it('rejects a spec without a root, and text that is not JSON', () => {
    expect(validateSurface(jsonRender({ elements: {} }))).toEqual(['no root component']);
    expect(validateSurface({ kind: 'json-render', text: '{"root":' })[0]).toMatch(/^not JSON/);
  });
});
