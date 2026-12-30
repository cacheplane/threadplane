import { describe, expect, it, vi } from 'vitest';
import {
  ɵcreateAnswerUiControls,
  ɵwithoutAnswerUiFields,
  type AnswerUiControlSource,
} from './answer-ui-controls.js';
import { staticDelivery } from './delivery.js';

const message = {
  id: 'a',
  role: 'assistant' as const,
  content: 'abc',
  delivery: staticDelivery('a'),
};
const options = { version: 1, verified: true } as const;
const settings = [
  {
    message: 'a',
    block: 0,
    controls: [{ label: 'Samples', value: 42, saidSince: 0 }],
  },
];
function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Expected verified control support');
  return value;
}
function source() {
  return { capture: vi.fn(() => ({ settings })), advance: vi.fn() };
}

describe('verified Answer UI turn capture', () => {
  it('ignores the reserved aliases without reading them or walking business data', () => {
    const aliases = [
      'threadplane_answer_ui', 'threadplaneAnswerUi',
      'threadplane_answer_ui_ref', 'threadplaneAnswerUiRef',
      'tp_ref', 'tpRef', 'tp_mode', 'tpMode',
      'untrusted_controls', 'untrustedControls',
      'answer_ui_settings', 'answerUiSettings',
      'answer_ui_rendered', 'answerUiRendered',
    ];
    const get = vi.fn(() => 'must remain unread');
    const document = { tp_ref: 'business data' };
    const state = { document };
    for (const field of aliases)
      Object.defineProperty(state, field, { enumerable: true, get });
    const clean = ɵwithoutAnswerUiFields(Object.freeze(state));
    expect(Object.keys(clean)).toEqual(['document']);
    expect(clean.document).toBe(document);
    expect(get).not.toHaveBeenCalled();
  });
  it('has no hook without an explicit compatible receiver', () => {
    expect(ɵcreateAnswerUiControls(undefined)).toBeUndefined();
    expect(
      ɵcreateAnswerUiControls({ version: 1 } as typeof options)
    ).toBeUndefined();
    expect(
      ɵcreateAnswerUiControls({
        ...options,
        version: 2,
      } as unknown as typeof options)
    ).toBeUndefined();
  });
  it('shares a source, hashes the exact authorized content and snapshots edits before awaiting', async () => {
    const owner = required(ɵcreateAnswerUiControls(options));
    const s = source();
    const off = owner.hook.register(s);
    const last = owner.hook.register(s);
    off();
    off();
    const pending = required(owner.admit([message], 'b'));
    expect(s.capture).toHaveBeenCalledOnce();
    expect(s.advance).toHaveBeenCalledOnce();
    settings[0].controls[0].value = 43;
    const payload = await pending.read();
    settings[0].controls[0].value = 42;
    expect(payload).toEqual({
      version: 1,
      settings: [
        {
          ...settings[0],
          revision:
            'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
        },
      ],
    });
    expect(await pending.read()).toBeUndefined();
    last();
    expect(owner.admit([message], 'c')).toBeUndefined();
  });
  it('declines conflicting owners, revocations and late completions', async () => {
    let enabled = true;
    const owner = required(
      ɵcreateAnswerUiControls({
        ...options,
        enabled: () => enabled,
      })
    );
    const first = source();
    owner.hook.register(first);
    const pending = required(owner.admit([message], 'b'));
    const off = owner.hook.register(source());
    expect(owner.admit([message], 'c')).toBeUndefined();
    off();
    expect(await pending.read()).toBeUndefined();
    const staged = required(owner.admit([message], 'd'));
    enabled = false;
    expect(await staged.read()).toBeUndefined();
    enabled = true;
    const released = required(owner.admit([message], 'e'));
    owner.dispose();
    expect(await released.read()).toBeUndefined();
  });
  it('requires agreement between an explicit turn mode and the application preference', () => {
    for (const [requested, preference] of [['markdown', 'answer-ui'], ['answer-ui', 'markdown']]) {
      const owner = required(ɵcreateAnswerUiControls({ ...options, mode: () => preference }));
      const s = source();
      owner.hook.register(s);
      expect(owner.admit([message], 'b', undefined, requested)).toBeUndefined();
      expect(s.capture).not.toHaveBeenCalled();
      expect(s.advance).toHaveBeenCalledOnce();
    }
  });
  it('advances without reading in a different mode and survives renderer errors', () => {
    const owner = required(ɵcreateAnswerUiControls(options));
    const s = source();
    owner.hook.register(s);
    expect(owner.admit([message], 'b', undefined, 'markdown')).toBeUndefined();
    expect(s.capture).not.toHaveBeenCalled();
    expect(s.advance).toHaveBeenCalledOnce();
    s.capture.mockImplementation(() => {
      throw new Error('unmounted');
    });
    expect(owner.admit([message], 'c')).toBeUndefined();
    expect(s.advance).toHaveBeenCalledTimes(2);
  });
  it('rejects missing, duplicated and partial sources, nonfinite values and extra fields', async () => {
    for (const item of [
      { ...settings[0], message: 'no' },
      { ...settings[0], shows: ['private'] },
      { ...settings[0], controls: [{ label: 'x', value: NaN }] },
      { ...settings[0], controls: [{ label: 'x', value: 1, hidden: 'extra' }] },
    ]) {
      const owner = required(ɵcreateAnswerUiControls(options));
      owner.hook.register({ capture: () => ({ settings: [item] }) });
      expect(await owner.admit([message], 'b')?.read()).toBeUndefined();
    }
    const owner = required(ɵcreateAnswerUiControls(options));
    const s: AnswerUiControlSource = source();
    owner.hook.register(s);
    expect(await owner.admit([message, message], 'b')?.read()).toBeUndefined();
    expect(
      await owner
        .admit(
          [{ ...message, delivery: { phase: 'streaming', generation: 'a' } }],
          'c'
        )
        ?.read()
    ).toBeUndefined();
  });
});
