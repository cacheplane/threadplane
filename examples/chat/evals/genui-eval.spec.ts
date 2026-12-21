import { A2UI_BASIC_CATALOG_ID } from '@threadplane/a2ui';
import { describe, expect, it } from 'vitest';
import { surfaceComponents, validateSurface, type Surface } from './genui-eval';

// Offline checks of the surface helpers. No agent, no model, no judge.

const a2ui = (...messages: object[]): Surface => ({
  kind: 'a2ui',
  text: ['---a2ui_JSON---', ...messages.map((m) => JSON.stringify(m))].join('\n'),
});
const create = (surfaceId = 's', components?: object[]) => ({
  version: '1.0',
  createSurface: { surfaceId, catalogId: A2UI_BASIC_CATALOG_ID, ...(components && { components }) },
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
  { id: 'email', component: 'TextField', label: 'Email' },
  { id: 'send', component: 'Button', child: 'sendLabel' },
  { id: 'sendLabel', component: 'Text', text: 'Send' },
];

describe('validateSurface on an A2UI surface', () => {
  it('passes a created surface whose components are attached to the root', () => {
    expect(validateSurface(a2ui(create(), update(FORM)))).toEqual([]);
  });

  it('reports a child that is not defined, a type outside the catalog and a loose component', () => {
    const surface = a2ui(
      create(),
      update([
        { id: 'root', component: 'Column', children: ['missing'] },
        { id: 'chart', component: 'LineChart' },
      ])
    );
    expect(validateSurface(surface)).toEqual([
      'root: child missing is not defined',
      'chart: LineChart is not in the catalog',
      'chart: not attached to the root',
    ]);
  });

  it('accepts the catalog you pass', () => {
    const surface = a2ui(create(), update([{ id: 'root', component: 'stat_card' }]));
    expect(validateSurface(surface, new Set(['stat_card']))).toEqual([]);
  });

  it('reports the line the reader stopped at', () => {
    const surface = a2ui(create(), update(FORM));
    expect(validateSurface({ ...surface, text: `${surface.text}\n{"updateComponents":` })).toEqual([
      expect.stringMatching(/^line 3 of 3 is not an A2UI 1\.0 message: /),
    ]);
  });

  it('rejects a message without the 1.0 version', () => {
    const unversioned = { createSurface: { surfaceId: 's' } };
    expect(validateSurface(a2ui(unversioned, update(FORM)))).toEqual([
      expect.stringMatching(/^line 1 of 2 is not an A2UI 1\.0 message: /),
      'no surface is left to render',
    ]);
  });

  it('reads components sent with createSurface', () => {
    expect(validateSurface(a2ui(create('s', FORM)))).toEqual([]);
  });

  it('counts a component once when a later message updates it', () => {
    const surface = a2ui(
      create(),
      update(FORM),
      update([{ id: 'email', component: 'TextField', label: 'Work email' }])
    );
    expect(validateSurface(surface)).toEqual([]);
    expect(surfaceComponents(surface).filter((c) => c.type === 'TextField')).toHaveLength(1);
  });

  it('rejects a surface that was created but has no root', () => {
    expect(validateSurface(a2ui(create()))).toEqual(['no root component']);
  });

  it('rejects components for a surface that was never created', () => {
    expect(validateSurface(a2ui(update(FORM)))).toEqual(['no createSurface message']);
  });

  it('drops a deleted surface', () => {
    const surface = a2ui(create(), update(FORM), { version: '1.0', deleteSurface: { surfaceId: 's' } });
    expect(surfaceComponents(surface)).toEqual([]);
    expect(validateSurface(surface)).toEqual(['no surface is left to render']);
  });

  it('checks each surface on its own', () => {
    const surface = a2ui(
      create('a'),
      update(FORM, 'a'),
      create('b'),
      update([{ id: 'card', component: 'Card' }], 'b')
    );
    expect(validateSurface(surface)).toEqual([
      'surface b · no root component',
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

  it('rejects a spec without a root, and text that is not JSON', () => {
    expect(validateSurface(jsonRender({ elements: {} }))).toEqual(['no root component']);
    expect(validateSurface({ kind: 'json-render', text: '{"root":' })[0]).toMatch(/^not JSON/);
  });
});
