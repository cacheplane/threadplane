import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createDirectiveRegistry,
  DEFAULT_MAX_ACTION_STEPS,
  resolvePropValue,
} from '@json-render/core';
import { z } from 'zod';
import { createRenderState } from '@threadplane/content/render-state';
import {
  RenderSpec,
  type ReactRenderRegistry,
  type RenderEvent,
  type RenderSpecData,
  type RenderViewProps,
} from './index';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const Button = ({ props, emit }: RenderViewProps) => (
  <button onClick={() => emit?.('press')}>
    {String(props['label'] ?? '')}
  </button>
);
const Field = ({ props, bindings, set }: RenderViewProps) => (
  <input
    aria-label={String(props['label'] ?? '')}
    value={String(props['value'] ?? '')}
    readOnly={set === undefined}
    onChange={(event) => {
      const path = bindings?.['value'];
      if (path) set?.(path, event.target.value);
    }}
  />
);
const Text = ({ props }: RenderViewProps) => (
  <p>{String(props['text'] ?? '')}</p>
);
const Box = ({ children }: RenderViewProps) => <section>{children}</section>;
const Form = ({ props, emit, children }: RenderViewProps) => (
  <form
    aria-label={String(props['label'] ?? '')}
    onSubmit={(event) => emit?.('submit', undefined, event)}
  >
    {children}
  </form>
);
const registry: ReactRenderRegistry = { Box, Button, Field, Form, Text };
/** Collects what the tree did, leaving out mount notifications covered in lifecycle.spec.tsx. */
const record = (events: RenderEvent[]) => (event: RenderEvent) => {
  if (event.type !== 'lifecycle') events.push(event);
};
const settle = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

describe('RenderSpec interaction', () => {
  it('filters nested repeats and preserves the original row for slots and edits', () => {
    const status = { $upper: { $item: 'status' } };
    const inputs: unknown[] = [];
    const directives = createDirectiveRegistry([
      {
        name: '$upper',
        schema: z.object({ $upper: z.unknown() }),
        resolve: (value, context) => {
          inputs.push(value);
          return String(
            resolvePropValue((value as { $upper: unknown }).$upper, context)
          ).toUpperCase();
        },
      },
    ]);
    const Rows = ({ children, slots }: RenderViewProps) => (
      <article>
        <header>{slots?.['titles']}</header>
        {children}
      </article>
    );
    const spec: RenderSpecData = {
      root: 'groups',
      elements: {
        groups: {
          type: 'Box',
          props: {},
          repeat: { statePath: '/groups' },
          children: ['rows'],
        },
        rows: {
          type: 'Rows',
          props: {},
          repeat: { statePath: { $item: '/rows' }, key: 'name' },
          visible: [{ $state: '/show' }, { $value: status, eq: 'ACTIVE' }],
          slots: { titles: ['title', 'groups', 'missing'] },
          children: ['field'],
        },
        title: { type: 'Text', props: { text: { $upper: { $item: 'name' } } } },
        field: {
          type: 'Field',
          props: { label: { $index: true }, value: { $bindItem: 'name' } },
        },
      },
    };
    const store = createRenderState({
      show: true,
      groups: [
        { rows: [] },
        {
          rows: [
            { name: 'Ada', status: 'away' },
            { name: 'Bea', status: 'active' },
          ],
        },
      ],
    });
    const view = render(
      <RenderSpec
        spec={spec}
        registry={{ ...registry, Rows }}
        store={store}
        directives={directives}
      />
    );
    expect(view.getAllByRole('article')).toHaveLength(2);
    expect(view.getByText('BEA').closest('header')).toBeTruthy();
    expect(view.queryByText('ADA')).toBeNull();
    expect(inputs.every(Object.isFrozen)).toBe(true);
    expect(Object.isFrozen(status)).toBe(false);
    fireEvent.change(view.getByRole('textbox', { name: '1' }), {
      target: { value: 'Grace' },
    });
    expect(store.get('/groups/1/rows/1/name')).toBe('Grace');
    expect(store.get('/groups/1/rows/0/name')).toBe('Ada');
    expect(view.getByText('GRACE')).toBeTruthy();
    act(() => store.set('/show', false));
    expect(view.queryByRole('article')).toBeNull();
  });

  it('runs follow-ups in order with frozen params from the latest row and state', async () => {
    const store = createRenderState({ rows: [{ id: 'a' }], status: 'idle' });
    const finish = vi.fn();
    let release!: () => void;
    const spec: RenderSpecData = {
      root: 'rows',
      elements: {
        rows: {
          type: 'Box',
          props: {},
          repeat: { statePath: '/rows' },
          children: ['go'],
        },
        go: {
          type: 'Button',
          props: { label: 'Go' },
          on: {
            press: {
              action: 'start',
              onSuccess: [
                { set: { '/status': 'started' } },
                { action: 'wait' },
                {
                  action: 'finish',
                  params: {
                    status: { $state: '/status' },
                    id: { $item: 'id' },
                  },
                },
              ],
            },
          },
        },
      },
    };
    const view = render(
      <RenderSpec
        spec={spec}
        registry={registry}
        store={store}
        handlers={{
          start: () => undefined,
          wait: () => new Promise<void>((done) => (release = done)),
          finish,
        }}
      />
    );
    fireEvent.click(view.getByRole('button'));
    expect(store.get('/status')).toBe('started');
    expect(finish).not.toHaveBeenCalled();
    act(() => store.set('/rows/0/id', 'b'));
    release();
    await settle();
    expect(finish).toHaveBeenCalledWith({ status: 'started', id: 'b' });
    expect(Object.isFrozen(finish.mock.calls[0][0])).toBe(true);
    fireEvent.click(view.getByRole('button'));
    view.unmount();
    release();
    await settle();
    expect(finish).toHaveBeenCalledTimes(1);
  });

  it('routes a rejected success step to the ordered error sequence', async () => {
    const store = createRenderState({ error: '' });
    const recover = vi.fn();
    const skipped = vi.fn();
    const spec: RenderSpecData = {
      root: 'go',
      elements: {
        go: {
          type: 'Button',
          props: { label: 'Go' },
          on: {
            press: {
              action: 'start',
              onSuccess: [{ action: 'fail' }, { action: 'skipped' }],
              onError: [
                { set: { '/error': '$error.message' } },
                {
                  action: 'recover',
                  params: { message: { $state: '/error' } },
                },
              ],
            },
          },
        },
      },
    };
    const view = render(
      <RenderSpec
        spec={spec}
        registry={registry}
        store={store}
        handlers={{
          start: () => undefined,
          fail: async () => {
            throw new Error('Unavailable');
          },
          skipped,
          recover,
        }}
      />
    );
    fireEvent.click(view.getByRole('button'));
    await settle();
    expect(skipped).not.toHaveBeenCalled();
    expect(recover).toHaveBeenCalledWith({ message: 'Unavailable' });
  });

  it('skips incomplete steps and only navigates on success', () => {
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      ...window.location,
      href: 'https://app.test/start',
      assign,
    } as Location);
    const finish = vi.fn();
    const fail = vi.fn(() => {
      throw new Error('failed');
    });
    const spec = {
      root: 'go',
      elements: {
        go: {
          type: 'Button',
          props: { label: 'Go' },
          on: {
            press: {
              action: 'start',
              onSuccess: [
                null,
                {},
                { set: null },
                { navigate: null },
                { action: 'finish', params: [] },
                { action: 'fail' },
              ],
              onError: [{ navigate: '/unexpected' }, { action: 'finish' }],
            },
          },
        },
      },
    } as unknown as RenderSpecData;
    const view = render(
      <RenderSpec
        spec={spec}
        registry={registry}
        store={createRenderState()}
        handlers={{ start: () => undefined, fail, finish }}
      />
    );
    fireEvent.click(view.getByRole('button'));
    expect(assign).not.toHaveBeenCalled();
    expect(fail).toHaveBeenCalledOnce();
    expect(finish).toHaveBeenCalledExactlyOnceWith({});
  });

  it('shares the core follow-up budget across success and error steps', () => {
    const step = vi.fn();
    const warning = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    const spec: RenderSpecData = {
      root: 'go',
      elements: {
        go: {
          type: 'Button',
          props: { label: 'Go' },
          on: {
            press: {
              action: 'start',
              onSuccess: [{ action: 'fail' }],
              onError: Array.from(
                { length: DEFAULT_MAX_ACTION_STEPS + 1 },
                () => ({ action: 'step' })
              ),
            },
          },
        },
      },
    };
    const view = render(
      <RenderSpec
        spec={spec}
        registry={registry}
        handlers={{
          start: () => undefined,
          fail: () => {
            throw new Error('failed');
          },
          step,
        }}
      />
    );
    fireEvent.click(view.getByRole('button'));
    expect(step).toHaveBeenCalledTimes(DEFAULT_MAX_ACTION_STEPS - 1);
    expect(warning).toHaveBeenCalledTimes(1);
  });

  it('dispatches an element action to the named handler with resolved params', () => {
    const save = vi.fn((_params: object) => 'saved');
    const events: RenderEvent[] = [];
    const spec: RenderSpecData = {
      root: 'save',
      elements: {
        save: {
          type: 'Button',
          props: { label: 'Save' },
          on: {
            press: {
              action: 'save',
              params: { name: { $state: '/name' }, fixed: 1 },
            },
          },
        },
      },
    };
    const view = render(
      <RenderSpec
        spec={spec}
        registry={registry}
        state={{ name: 'Ada' }}
        handlers={{ save }}
        onEvent={record(events)}
      />
    );
    fireEvent.click(view.getByRole('button', { name: 'Save' }));
    expect(save).toHaveBeenCalledWith({ name: 'Ada', fixed: 1 });
    expect(Object.isFrozen(save.mock.calls[0][0])).toBe(true);
    expect(events).toEqual([
      {
        type: 'handler',
        action: 'save',
        params: { name: 'Ada', fixed: 1 },
        result: 'saved',
      },
    ]);
  });

  it('does nothing for an event with no binding or an action the application did not supply', () => {
    const known = vi.fn();
    const spec: RenderSpecData = {
      root: 'box',
      elements: {
        box: { type: 'Box', props: {}, children: ['a', 'b'] },
        a: { type: 'Button', props: { label: 'Unbound' } },
        b: {
          type: 'Button',
          props: { label: 'Unknown' },
          on: { press: { action: 'missing' } },
        },
      },
    };
    const view = render(
      <RenderSpec spec={spec} registry={registry} handlers={{ known }} />
    );
    fireEvent.click(view.getByRole('button', { name: 'Unbound' }));
    fireEvent.click(view.getByRole('button', { name: 'Unknown' }));
    expect(known).not.toHaveBeenCalled();
  });

  it('resolves $item params in the row that fired and merges the view payload over them', () => {
    const pick = vi.fn();
    const Row = ({ props, emit }: RenderViewProps) => (
      <button onClick={() => emit?.('press', { source: 'row' })}>
        {String(props['text'])}
      </button>
    );
    const spec: RenderSpecData = {
      root: 'rows',
      elements: {
        rows: {
          type: 'Box',
          props: {},
          children: ['row'],
          repeat: { statePath: '/rows', key: 'id' },
        },
        row: {
          type: 'Row',
          props: { text: { $item: 'text' } },
          on: {
            press: {
              action: 'pick',
              params: { id: { $item: 'id' }, source: 'spec' },
            },
          },
        },
      },
    };
    const view = render(
      <RenderSpec
        spec={spec}
        registry={{ ...registry, Row }}
        state={{
          rows: [
            { id: 'a', text: 'A' },
            { id: 'b', text: 'B' },
          ],
        }}
        handlers={{ pick }}
      />
    );
    fireEvent.click(view.getByRole('button', { name: 'B' }));
    expect(pick).toHaveBeenCalledWith({ id: 'b', source: 'row' });
  });

  it('reads state and row edits made by an earlier binding of the same event', () => {
    const store = createRenderState({ rows: [{ name: 'Ada' }], saved: false });
    const report = vi.fn();
    const spec: RenderSpecData = {
      root: 'rows',
      elements: {
        rows: {
          type: 'Box',
          props: {},
          children: ['save'],
          repeat: { statePath: '/rows' },
        },
        save: {
          type: 'Button',
          props: { label: 'Save' },
          on: {
            press: [
              { action: 'save', onSuccess: { set: { '/saved': true } } },
              {
                action: 'report',
                params: { name: { $item: 'name' }, saved: { $state: '/saved' } },
              },
            ],
          },
        },
      },
    };
    const view = render(
      <RenderSpec
        spec={spec}
        registry={registry}
        store={store}
        handlers={{ save: () => store.set('/rows/0/name', 'Grace'), report }}
      />
    );
    fireEvent.click(view.getByRole('button'));
    expect(report).toHaveBeenCalledWith({ name: 'Grace', saved: true });
  });

  it('runs every binding of an event in order', () => {
    const calls: string[] = [];
    const spec: RenderSpecData = {
      root: 'go',
      elements: {
        go: {
          type: 'Button',
          props: { label: 'Go' },
          on: { press: [{ action: 'first' }, { action: 'second' }] },
        },
      },
    };
    const view = render(
      <RenderSpec
        spec={spec}
        registry={registry}
        handlers={{
          first: () => calls.push('first'),
          second: () => calls.push('second'),
        }}
      />
    );
    fireEvent.click(view.getByRole('button', { name: 'Go' }));
    expect(calls).toEqual(['first', 'second']);
  });

  it('prevents the native default when a binding asks, before confirm and handler lookup', () => {
    const save = vi.fn();
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const form = (label: string, on: Record<string, unknown>) => ({
      type: 'Form',
      props: { label },
      on,
    });
    const spec: RenderSpecData = {
      root: 'box',
      elements: {
        box: {
          type: 'Box',
          props: {},
          children: ['saved', 'declined', 'unknown', 'plain'],
        },
        saved: form('Saved', { submit: { action: 'save', preventDefault: true } }),
        declined: form('Declined', {
          submit: {
            action: 'save',
            preventDefault: true,
            confirm: { title: 'Save', message: 'Save it?' },
          },
        }),
        unknown: form('Unknown', {
          submit: { action: 'missing', preventDefault: true },
        }),
        plain: form('Plain', { submit: { action: 'save' } }),
      },
    } as RenderSpecData;
    const view = render(
      <RenderSpec spec={spec} registry={registry} handlers={{ save }} />
    );
    const submit = (name: string) =>
      fireEvent.submit(view.getByRole('form', { name }));
    // fireEvent returns false when the default was prevented.
    expect(submit('Saved')).toBe(false);
    expect(submit('Declined')).toBe(false);
    expect(submit('Unknown')).toBe(false);
    expect(submit('Plain')).toBe(true);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('asks before an action with confirm and skips it when the user declines', () => {
    const remove = vi.fn();
    const confirm = vi
      .spyOn(window, 'confirm')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const spec: RenderSpecData = {
      root: 'remove',
      elements: {
        remove: {
          type: 'Button',
          props: { label: 'Remove' },
          on: {
            press: {
              action: 'remove',
              confirm: { title: 'Remove', message: 'Remove it?' },
            },
          },
        },
      },
    };
    const view = render(
      <RenderSpec spec={spec} registry={registry} handlers={{ remove }} />
    );
    fireEvent.click(view.getByRole('button', { name: 'Remove' }));
    expect(confirm).toHaveBeenCalledWith('Remove it?');
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(view.getByRole('button', { name: 'Remove' }));
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('writes bound input edits to a store and re-renders from it', () => {
    const store = createRenderState({ name: 'Ada' });
    const events: RenderEvent[] = [];
    const spec: RenderSpecData = {
      root: 'box',
      elements: {
        box: { type: 'Box', props: {}, children: ['field', 'echo'] },
        field: {
          type: 'Field',
          props: { label: 'Name', value: { $bindState: '/name' } },
        },
        echo: { type: 'Text', props: { text: { $state: '/name' } } },
      },
    };
    const view = render(
      <RenderSpec
        spec={spec}
        registry={registry}
        store={store}
        onEvent={record(events)}
      />
    );
    fireEvent.change(view.getByRole('textbox', { name: 'Name' }), {
      target: { value: 'Grace' },
    });
    expect(store.get('/name')).toBe('Grace');
    expect(view.getByText('Grace')).not.toBeNull();
    expect(events).toEqual([
      {
        type: 'stateChange',
        path: '/name',
        value: 'Grace',
        snapshot: { name: 'Grace' },
      },
    ]);
  });

  it('gives views no writer without a store', () => {
    const spec: RenderSpecData = {
      root: 'field',
      elements: {
        field: {
          type: 'Field',
          props: { label: 'Name', value: { $bindState: '/name' } },
        },
      },
    };
    const view = render(
      <RenderSpec spec={spec} registry={registry} state={{ name: 'Ada' }} />
    );
    expect(
      view.getByRole('textbox', { name: 'Name' }).hasAttribute('readonly')
    ).toBe(true);
  });

  it('refuses both state and store at once', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const spec: RenderSpecData = {
      root: 't',
      elements: { t: { type: 'Text', props: {} } },
    };
    expect(() =>
      render(
        // @ts-expect-error state and store are alternatives
        <RenderSpec
          spec={spec}
          registry={registry}
          state={{}}
          store={createRenderState()}
        />
      )
    ).toThrow(/state or a store/);
  });

  it('runs onSuccess set after a handler, and onError set with the error message', async () => {
    const store = createRenderState({ status: 'idle', error: '' });
    const spec: RenderSpecData = {
      root: 'box',
      elements: {
        box: { type: 'Box', props: {}, children: ['ok', 'bad'] },
        ok: {
          type: 'Button',
          props: { label: 'Ok' },
          on: {
            press: {
              action: 'work',
              onSuccess: { set: { '/status': 'done' } },
            },
          },
        },
        bad: {
          type: 'Button',
          props: { label: 'Bad' },
          on: {
            press: {
              action: 'fail',
              onError: { set: { '/error': '$error.message' } },
            },
          },
        },
      },
    };
    const view = render(
      <RenderSpec
        spec={spec}
        registry={registry}
        store={store}
        handlers={{
          work: async () => 'ok',
          fail: async () => {
            throw new Error('Network down');
          },
        }}
      />
    );
    fireEvent.click(view.getByRole('button', { name: 'Ok' }));
    expect(store.get('/status')).toBe('idle');
    await settle();
    expect(store.get('/status')).toBe('done');
    fireEvent.click(view.getByRole('button', { name: 'Bad' }));
    await settle();
    expect(store.get('/error')).toBe('Network down');
  });

  it('reports an async handler result once it settles', async () => {
    const events: RenderEvent[] = [];
    const spec: RenderSpecData = {
      root: 'go',
      elements: {
        go: {
          type: 'Button',
          props: { label: 'Go' },
          on: { press: { action: 'load' } },
        },
      },
    };
    const view = render(
      <RenderSpec
        spec={spec}
        registry={registry}
        handlers={{ load: async () => 42 }}
        onEvent={record(events)}
      />
    );
    fireEvent.click(view.getByRole('button', { name: 'Go' }));
    expect(events).toEqual([]);
    await settle();
    expect(events).toEqual([
      { type: 'handler', action: 'load', params: {}, result: 42 },
    ]);
  });

  it('runs an onSuccess and onError follow-up action by name', async () => {
    const after = vi.fn();
    const recover = vi.fn();
    const spec: RenderSpecData = {
      root: 'box',
      elements: {
        box: { type: 'Box', props: {}, children: ['a', 'b'] },
        a: {
          type: 'Button',
          props: { label: 'A' },
          on: { press: { action: 'ok', onSuccess: { action: 'after' } } },
        },
        b: {
          type: 'Button',
          props: { label: 'B' },
          on: { press: { action: 'boom', onError: { action: 'recover' } } },
        },
      },
    };
    const view = render(
      <RenderSpec
        spec={spec}
        registry={registry}
        handlers={{
          ok: () => undefined,
          boom: () => {
            throw new Error('x');
          },
          after,
          recover,
        }}
      />
    );
    fireEvent.click(view.getByRole('button', { name: 'A' }));
    fireEvent.click(view.getByRole('button', { name: 'B' }));
    expect(after).toHaveBeenCalledWith({});
    expect(recover).toHaveBeenCalledWith({});
  });

  it('rethrows a handler error when the binding has no onError', () => {
    const spec: RenderSpecData = {
      root: 'go',
      elements: {
        go: {
          type: 'Button',
          props: { label: 'Go' },
          on: { press: { action: 'boom' } },
        },
      },
    };
    let caught: unknown;
    const Catching = ({ props, emit }: RenderViewProps) => (
      <button
        onClick={() => {
          try {
            emit?.('press');
          } catch (error) {
            caught = error;
          }
        }}
      >
        {String(props['label'])}
      </button>
    );
    const view = render(
      <RenderSpec
        spec={spec}
        registry={{ Button: Catching }}
        handlers={{
          boom: () => {
            throw new Error('boom');
          },
        }}
      />
    );
    fireEvent.click(view.getByRole('button', { name: 'Go' }));
    expect((caught as Error).message).toBe('boom');
  });

  it('navigates on success only to a web or relative address', () => {
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      ...window.location,
      href: 'https://app.test/start',
      assign,
    } as Location);
    const spec: RenderSpecData = {
      root: 'box',
      elements: {
        box: { type: 'Box', props: {}, children: ['a', 'b'] },
        a: {
          type: 'Button',
          props: { label: 'Docs' },
          on: { press: { action: 'ok', onSuccess: { navigate: '/docs' } } },
        },
        b: {
          type: 'Button',
          props: { label: 'Script' },
          on: {
            press: {
              action: 'ok',
              onSuccess: { navigate: 'javascript:alert(1)' },
            },
          },
        },
      },
    };
    const view = render(
      <RenderSpec
        spec={spec}
        registry={registry}
        handlers={{ ok: () => undefined }}
      />
    );
    fireEvent.click(view.getByRole('button', { name: 'Docs' }));
    fireEvent.click(view.getByRole('button', { name: 'Script' }));
    expect(assign.mock.calls).toEqual([['https://app.test/docs']]);
  });

  it('reports a view result with its element key', () => {
    const events: RenderEvent[] = [];
    const Picker = ({ result }: RenderViewProps) => (
      <button onClick={() => result?.({ choice: 'yes' })}>Pick</button>
    );
    const spec: RenderSpecData = {
      root: 'picker',
      elements: { picker: { type: 'Picker', props: {} } },
    };
    const view = render(
      <RenderSpec
        spec={spec}
        registry={{ Picker }}
        onEvent={record(events)}
      />
    );
    fireEvent.click(view.getByRole('button', { name: 'Pick' }));
    expect(events).toEqual([
      { type: 'result', value: { choice: 'yes' }, elementKey: 'picker' },
    ]);
  });

  it('rejects a payload that is not plain data', () => {
    const save = vi.fn();
    let caught: unknown;
    const Leaky = ({ emit }: RenderViewProps) => (
      <button
        onClick={(event) => {
          try {
            emit?.('press', { event } as never);
          } catch (error) {
            caught = error;
          }
        }}
      >
        Leak
      </button>
    );
    const spec: RenderSpecData = {
      root: 'b',
      elements: {
        b: { type: 'Leaky', props: {}, on: { press: { action: 'save' } } },
      },
    };
    const view = render(
      <RenderSpec spec={spec} registry={{ Leaky }} handlers={{ save }} />
    );
    fireEvent.click(view.getByRole('button', { name: 'Leak' }));
    expect(caught).toBeInstanceOf(TypeError);
    expect(save).not.toHaveBeenCalled();
  });

  it('uses the latest handlers without remounting views', () => {
    const first = vi.fn();
    const second = vi.fn();
    const spec: RenderSpecData = {
      root: 'go',
      elements: {
        go: {
          type: 'Button',
          props: { label: 'Go' },
          on: { press: { action: 'run' } },
        },
      },
    };
    const view = render(
      <RenderSpec spec={spec} registry={registry} handlers={{ run: first }} />
    );
    const button = view.getByRole('button', { name: 'Go' });
    view.rerender(
      <RenderSpec spec={spec} registry={registry} handlers={{ run: second }} />
    );
    expect(view.getByRole('button', { name: 'Go' })).toBe(button);
    fireEvent.click(button);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('drops async follow-ups and events after the tree unmounts', async () => {
    const store = createRenderState({ status: 'idle' });
    const events: RenderEvent[] = [];
    let resolve!: () => void;
    const spec: RenderSpecData = {
      root: 'go',
      elements: {
        go: {
          type: 'Button',
          props: { label: 'Go' },
          on: {
            press: {
              action: 'slow',
              onSuccess: { set: { '/status': 'done' } },
            },
          },
        },
      },
    };
    const view = render(
      <RenderSpec
        spec={spec}
        registry={registry}
        store={store}
        handlers={{ slow: () => new Promise<void>((done) => (resolve = done)) }}
        onEvent={record(events)}
      />
    );
    fireEvent.click(view.getByRole('button', { name: 'Go' }));
    view.unmount();
    resolve();
    await settle();
    expect(store.get('/status')).toBe('idle');
    expect(events).toEqual([]);
  });

  it('gives a readiness fallback no way to act', () => {
    const seen: RenderViewProps[] = [];
    const Fallback = (view: RenderViewProps) => {
      seen.push(view);
      return <p>waiting</p>;
    };
    const spec: RenderSpecData = {
      root: 'b',
      elements: {
        b: {
          type: 'Gated',
          props: { label: 'x' },
          on: { press: { action: 'save' } },
        },
      },
    };
    render(
      <RenderSpec
        spec={spec}
        registry={{
          Gated: {
            kind: 'readiness',
            component: Button,
            isReady: () => false,
            fallback: Fallback,
          },
        }}
        store={createRenderState()}
        handlers={{ save: () => undefined }}
      />
    );
    expect(seen.at(-1)?.emit).toBeUndefined();
    expect(seen.at(-1)?.set).toBeUndefined();
    expect(seen.at(-1)?.result).toBeUndefined();
  });
});
