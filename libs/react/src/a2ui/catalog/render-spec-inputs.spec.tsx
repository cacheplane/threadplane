import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { completeDelivery, type Message } from '@threadplane/core';
import { createMessageContent } from '@threadplane/content/messages';
import { createRenderState } from '@threadplane/content/render-state';
import { MessageList } from '../../chat/index';
import { RenderSpec, type RenderSpecData } from '../../render/index';
import { a2uiBasicCatalog } from '../index';

afterEach(cleanup);

// The basic catalog used as the registry of a JSON Render spec, with no A2UI
// surface around it: an input writes through the view's `set`.
const spec: RenderSpecData = {
  root: 'body',
  elements: {
    body: {
      type: 'Column',
      props: {},
      children: ['only', 'echo', 'note', 'level', 'pick', 'day', 'fixed'],
    },
    only: {
      type: 'CheckBox',
      props: { label: 'Delayed only', value: { $bindState: '/only' } },
    },
    echo: { type: 'Text', props: { text: { $state: '/note' } } },
    note: {
      type: 'TextField',
      props: { label: 'Note', value: { $bindState: '/note' } },
    },
    level: {
      type: 'Slider',
      props: { label: 'Level', min: 0, max: 10, value: { $bindState: '/level' } },
    },
    pick: {
      type: 'ChoicePicker',
      props: {
        label: 'Hub',
        options: [
          { label: 'Denver', value: 'DEN' },
          { label: 'Newark', value: 'EWR' },
        ],
        value: { $bindState: '/hub' },
      },
    },
    day: {
      type: 'DateTimeInput',
      props: { label: 'Day', value: { $bindState: '/day' } },
    },
    fixed: { type: 'CheckBox', props: { label: 'Literal', value: true } },
  },
};
const initial = () => ({
  only: false,
  note: 'first',
  level: 2,
  hub: ['DEN'],
  day: '2026-12-23',
});

describe('the basic catalog as a JSON Render registry', () => {
  it('writes each bound input to the store and updates what reads the same path', () => {
    const store = createRenderState(initial());
    const view = render(
      <RenderSpec spec={spec} registry={a2uiBasicCatalog()} store={store} />
    );
    const only = view.getByRole('checkbox', {
      name: 'Delayed only',
    }) as HTMLInputElement;
    expect(only.disabled).toBe(false);
    fireEvent.click(only);
    expect(only.checked).toBe(true);

    const note = view.getByRole('textbox', { name: 'Note' }) as HTMLInputElement;
    expect(note.readOnly).toBe(false);
    fireEvent.change(note, { target: { value: 'Gate change at B7' } });
    expect(note.value).toBe('Gate change at B7');
    expect(view.getByText('Gate change at B7')).toBeTruthy();

    // No surface projects a step here, so the slider keeps whole numbers.
    expect(view.getByRole('slider').getAttribute('step')).toBeNull();
    fireEvent.change(view.getByRole('slider'), { target: { value: '7' } });
    fireEvent.click(view.getByRole('radio', { name: 'Newark' }));
    fireEvent.change(view.getByLabelText('Day'), {
      target: { value: '2026-12-24' },
    });
    expect(store.getSnapshot()).toEqual({
      only: true,
      note: 'Gate change at B7',
      level: 7,
      hub: ['EWR'],
      day: '2026-12-24',
    });
    // The same elements took every edit: nothing was remounted.
    expect(view.getByRole('checkbox', { name: 'Delayed only' })).toBe(only);
    expect(view.getByRole('textbox', { name: 'Note' })).toBe(note);
  });

  it('keeps an input with a literal value disabled', () => {
    const view = render(
      <RenderSpec
        spec={spec}
        registry={a2uiBasicCatalog()}
        store={createRenderState(initial())}
      />
    );
    const fixed = view.getByRole('checkbox', {
      name: 'Literal',
    }) as HTMLInputElement;
    expect(fixed.checked).toBe(true);
    expect(fixed.disabled).toBe(true);
  });

  it('stays read-only when the tree has state and no store', () => {
    const view = render(
      <RenderSpec spec={spec} registry={a2uiBasicCatalog()} state={initial()} />
    );
    const only = view.getByRole('checkbox', {
      name: 'Delayed only',
    }) as HTMLInputElement;
    const note = view.getByRole('textbox', { name: 'Note' }) as HTMLInputElement;
    expect(only.disabled).toBe(true);
    expect(note.readOnly).toBe(true);
    expect((view.getByRole('slider') as HTMLInputElement).disabled).toBe(true);
  });
});

describe('the basic catalog as the registry of a transcript', () => {
  // The spec as the example graph writes it: `{ statePath }` bindings and its
  // own `state`.
  const content = JSON.stringify({
    root: 'body',
    elements: {
      body: { type: 'Column', children: ['only', 'note'] },
      only: {
        type: 'CheckBox',
        props: { label: 'Delayed only', value: { statePath: '/only' } },
      },
      note: {
        type: 'TextField',
        props: { label: 'Note', value: { statePath: '/note' } },
      },
    },
    state: { only: false, note: '' },
  });
  const message: Message = {
    id: 'a',
    role: 'assistant',
    content,
    delivery: completeDelivery('g', 'success'),
  };
  const rows = createMessageContent().project({
    status: 'idle',
    messages: [message],
    toolCalls: [],
  });

  it('takes input once the spec trees are interactive', () => {
    const view = render(
      <MessageList
        rows={rows}
        generativeUi={{ registry: a2uiBasicCatalog(), handlers: {} }}
      />
    );
    const only = view.getByRole('checkbox', {
      name: 'Delayed only',
    }) as HTMLInputElement;
    const note = view.getByRole('textbox', { name: 'Note' }) as HTMLInputElement;
    fireEvent.click(only);
    fireEvent.change(note, { target: { value: 'Gate change at B7' } });
    expect(only.checked).toBe(true);
    expect(note.value).toBe('Gate change at B7');
    expect(view.getByRole('checkbox', { name: 'Delayed only' })).toBe(only);
  });

  it('is read-only with a registry alone', () => {
    const view = render(
      <MessageList rows={rows} generativeUi={{ registry: a2uiBasicCatalog() }} />
    );
    const only = view.getByRole('checkbox', {
      name: 'Delayed only',
    }) as HTMLInputElement;
    expect(only.disabled).toBe(true);
  });
});
