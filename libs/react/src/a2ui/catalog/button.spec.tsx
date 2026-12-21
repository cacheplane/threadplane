import { Host, store } from '../../../test/a2ui.js';
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type A2uiActionMessage } from '@threadplane/content/a2ui';

const form = [
  { id: 'root', component: 'Column', children: ['name', 'go'] },
  {
    id: 'name',
    component: 'TextField',
    label: 'Name',
    value: { '@path': '/name' },
  },
  {
    id: 'go',
    component: 'Button',
    child: 'label',
    variant: 'primary',
    action: {
      event: {
        name: 'book',
        context: { guest: { '@path': '/name' }, source: 'form' },
      },
    },
  },
  { id: 'label', component: 'Text', text: 'Book <b>now</b>' },
];

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (
    this: HTMLDialogElement
  ) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  });
});
afterEach(cleanup);

describe('A2UI Button', () => {
  it('renders a native button around its literal child', () => {
    const view = render(
      <Host
        surfaces={store(form, { name: 'Ada' })}
        onAction={() => undefined}
      />
    );
    const button = view.getByRole('button', {
      name: 'Book <b>now</b>',
    }) as HTMLButtonElement;
    expect(button.type).toBe('button');
    expect(button.className).toBe('a2ui-btn a2ui-btn--primary');
    expect(button.disabled).toBe(false);
    expect(button.querySelector('b')).toBeNull();
    expect(view.container.querySelector('[data-a2ui-unsupported]')).toBeNull();
  });

  it('sends one action with context read from the store at the moment of the press', async () => {
    const surfaces = store(form, { name: 'Ada' });
    const onAction = vi.fn();
    const view = render(<Host surfaces={surfaces} onAction={onAction} />);
    fireEvent.change(view.getByRole('textbox', { name: 'Name' }), {
      target: { value: 'Grace' },
    });
    await act(async () => {
      fireEvent.click(view.getByRole('button'));
    });
    expect(onAction).toHaveBeenCalledTimes(1);
    const message = onAction.mock.calls[0][0] as A2uiActionMessage;
    expect(message.version).toBe('1.0');
    expect(message.action).toMatchObject({
      name: 'book',
      surfaceId: 's',
      sourceComponentId: 'go',
      context: { guest: 'Grace', source: 'form' },
    });
    expect(Number.isNaN(Date.parse(message.action.timestamp))).toBe(false);
    expect(surfaces.runtime.metadata()).toEqual({});
    // The press changes nothing in the store.
    expect(surfaces.getSnapshot().surfaces[0].dataModel).toEqual({
      name: 'Grace',
    });
  });

  it('attaches the edited data model when the surface asked for it', async () => {
    const surfaces = store(
      form,
      { name: 'Ada', kept: 1 },
      { sendDataModel: true, allowDataModel: true }
    );
    const onAction = vi.fn();
    const view = render(<Host surfaces={surfaces} onAction={onAction} />);
    fireEvent.change(view.getByRole('textbox', { name: 'Name' }), {
      target: { value: 'Grace' },
    });
    await act(async () => {
      fireEvent.click(view.getByRole('button'));
    });
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(surfaces.runtime.metadata()).toEqual({
      a2uiRendererDataModel: {
        version: '1.0',
        surfaces: { s: { name: 'Grace', kept: 1 } },
      },
    });
  });

  it('uses the handler and snapshot of the latest render', async () => {
    const surfaces = store(form, { name: 'Ada' });
    const first = vi.fn();
    const second = vi.fn();
    const view = render(<Host surfaces={surfaces} onAction={first} />);
    const button = view.getByRole('button');
    view.rerender(<Host surfaces={surfaces} onAction={second} />);
    surfaces.apply({
      version: '1.0',
      updateDataModel: { surfaceId: 's', path: '/name', value: 'Agent' },
    });
    view.rerender(<Host surfaces={surfaces} onAction={second} />);
    expect(view.getByRole('button')).toBe(button);
    await act(async () => {
      fireEvent.click(button);
    });
    expect(first).not.toHaveBeenCalled();
    expect(second.mock.calls[0][0].action.context.guest).toBe('Agent');
  });

  it('sends once per press under StrictMode', async () => {
    const onAction = vi.fn();
    const view = render(
      <StrictMode>
        <Host surfaces={store(form, { name: 'Ada' })} onAction={onAction} />
      </StrictMode>
    );
    await act(async () => {
      fireEvent.click(view.getByRole('button'));
    });
    await act(async () => {
      fireEvent.click(view.getByRole('button'));
    });
    expect(onAction).toHaveBeenCalledTimes(2);
  });

  it('is disabled on a detached snapshot or when its own check fails', () => {
    const none = render(
      <Host editable={false} surfaces={store(form, { name: 'Ada' })} />
    );
    expect((none.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    const onAction = vi.fn();
    const view = render(
      <Host
        onAction={onAction}
        surfaces={store(
          [
            { id: 'root', component: 'Column', children: ['off', 'bound'] },
            {
              id: 'off',
              component: 'Button',
              child: 'a',
              '@checks': [{ condition: false, message: 'Disabled' }],
              action: { event: { name: 'x' } },
            },
            { id: 'a', component: 'Text', text: 'Off' },
            {
              id: 'bound',
              component: 'Button',
              child: 'b',
              '@checks': [
                { condition: { '@path': '/enabled' }, message: 'Busy' },
              ],
              action: { event: { name: 'y' } },
            },
            { id: 'b', component: 'Text', text: 'Bound' },
          ],
          { enabled: false }
        )}
      />
    );
    for (const name of ['Off', 'Bound']) {
      const button = view.getByRole('button', { name }) as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      fireEvent.click(button);
    }
    expect(onAction).not.toHaveBeenCalled();
  });

  it('rejects missing actions and missing child slots', () => {
    for (const properties of [
      { child: 'a' },
      { action: { event: { name: 'x' } } },
    ]) {
      expect(() =>
        store([{ id: 'root', component: 'Button', ...properties }])
      ).toThrow();
    }
  });

  it('maps variants and falls back to the default', () => {
    const view = render(
      <Host
        onAction={() => undefined}
        surfaces={store([
          { id: 'root', component: 'Row', children: ['a', 'b', 'c'] },
          ...['borderless', 'default', ''].flatMap((variant, index) => [
            {
              id: 'abc'[index],
              component: 'Button',
              child: 'label' + index,
              ...(variant ? { variant } : {}),
              action: { event: { name: 'n' } },
            },
            { id: 'label' + index, component: 'Text', text: 'Press' },
          ]),
        ])}
      />
    );
    expect(
      view.getAllByRole('button').map((button) => button.className)
    ).toEqual([
      'a2ui-btn a2ui-btn--borderless',
      'a2ui-btn a2ui-btn--default',
      'a2ui-btn a2ui-btn--default',
    ]);
  });

  it('server renders an enabled button when a handler is given', () => {
    const html = renderToString(
      <Host
        surfaces={store(form, { name: 'Ada' })}
        onAction={() => undefined}
      />
    );
    expect(html).toContain('class="a2ui-btn a2ui-btn--primary"');
    expect(html).not.toContain('disabled');
  });
});

describe('A2UI Button as a Modal trigger', () => {
  const modal = (button: Record<string, unknown> = {}) => [
    { id: 'root', component: 'Modal', trigger: 'open', content: 'body' },
    {
      id: 'open',
      component: 'Button',
      child: 'label',
      action: { event: { name: 'viewed' } },
      ...button,
    },
    { id: 'label', component: 'Text', text: 'Details' },
    { id: 'body', component: 'Text', text: 'Fare rules' },
  ];

  it('is the only control, opens the modal without sending an event, and reports its state', () => {
    const view = render(<Host surfaces={store(modal())} />);
    const buttons = view.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    const button = buttons[0] as HTMLButtonElement;
    expect(button.tagName).toBe('BUTTON');
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    const wrapper = view.container.querySelector(
      '.a2ui-modal__trigger'
    ) as HTMLElement;
    expect(wrapper.hasAttribute('role')).toBe(false);
    expect(wrapper.hasAttribute('tabindex')).toBe(false);
    fireEvent.click(button);
    expect(view.container.querySelector('dialog')?.textContent).toContain(
      'Fare rules'
    );
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledOnce();
  });

  it('sends its action and opens the modal on one press', async () => {
    const onAction = vi.fn();
    const view = render(
      <Host
        surfaces={store(modal({ action: { event: { name: 'viewed' } } }))}
        onAction={onAction}
      />
    );
    await act(async () => {
      fireEvent.click(view.getByRole('button', { name: 'Details' }));
    });
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(view.container.querySelector('dialog')).toBeTruthy();
  });

  it('stays disabled, and opens nothing, when its check fails', () => {
    const view = render(
      <Host
        surfaces={store(
          modal({ '@checks': [{ condition: false, message: 'Blocked' }] })
        )}
      />
    );
    const button = view.getByRole('button') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(view.container.querySelector('dialog')).toBeNull();
  });

  it('claims the trigger once under StrictMode and releases it on unmount', () => {
    const surfaces = store(modal());
    const view = render(
      <StrictMode>
        <Host surfaces={surfaces} />
      </StrictMode>
    );
    expect(
      view.container.querySelector('.a2ui-modal__trigger')?.hasAttribute('role')
    ).toBe(false);
    // The trigger becomes plain text: the wrapper is the control again.
    surfaces.apply({
      version: '1.0',
      updateComponents: {
        surfaceId: 's',
        components: [{ id: 'open', component: 'Text', text: 'Details' }],
      },
    });
    view.rerender(
      <StrictMode>
        <Host surfaces={surfaces} />
      </StrictMode>
    );
    const wrapper = view.getByRole('button', { name: 'Details' });
    expect(wrapper.className).toBe('a2ui-modal__trigger');
    expect(wrapper.tabIndex).toBe(0);
  });
});
