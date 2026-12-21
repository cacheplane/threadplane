import { Host, store } from '../../../test/a2ui.js';
import {
  act,
  cleanup,
  fireEvent,
  render,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type A2uiActionMessage,
  type A2uiSurfaces,
  type A2uiErrorMessage,
} from '@threadplane/content/a2ui';

afterEach(cleanup);

const set = (surfaces: A2uiSurfaces, path: string, value: unknown) =>
  act(() =>
    surfaces.apply({
      version: '1.0',
      updateDataModel: { surfaceId: 's', path, value },
    })
  );
const legs: readonly Record<string, unknown>[] = [
  { id: 'root', component: 'Column', children: ['title', 'list', 'send'] },
  { id: 'title', component: 'Text', text: 'Legs' },
  {
    id: 'list',
    component: 'List',
    children: { path: '/legs', componentId: 'leg' },
  },
  { id: 'leg', component: 'Row', children: ['line', 'seat', 'pick', 'open'] },
  {
    id: 'line',
    component: 'Text',
    text: {
      '@call': 'formatString',
      args: { value: '${from} to ${to} (${/carrier})' },
    },
  },
  {
    id: 'seat',
    component: 'TextField',
    label: { '@path': 'from' },
    value: { '@path': 'seat' },
    '@checks': [
      {
        condition: {
          '@call': 'required',
          args: { value: { '@path': 'seat' } },
        },
        message: 'Pick a seat',
      },
    ],
  },
  {
    id: 'pick',
    component: 'Button',
    child: 'pickLabel',
    '@checks': [
      {
        condition: {
          '@call': 'required',
          args: { value: { '@path': 'seat' } },
        },
        message: 'Pick a seat',
      },
    ],
    action: {
      event: {
        name: 'pick',
        context: { from: { '@path': 'from' }, seat: { '@path': 'seat' } },
      },
    },
  },
  { id: 'pickLabel', component: 'Text', text: { '@path': 'to' } },
  {
    id: 'open',
    component: 'Button',
    child: 'openLabel',
    action: {
      functionCall: {
        '@call': 'openUrl',
        args: {
          url: {
            '@call': 'formatString',
            args: { value: 'https://example.test/${to}' },
          },
        },
      },
    },
  },
  { id: 'openLabel', component: 'Text', text: 'Details' },
  {
    id: 'send',
    component: 'Button',
    child: 'sendLabel',
    action: { event: { name: 'send' } },
  },
  { id: 'sendLabel', component: 'Text', text: 'Send' },
];
const data = () => ({
  carrier: 'TGV',
  legs: [
    { from: 'Paris', to: 'Lyon', seat: '12A' },
    { from: 'Lyon', to: 'Nice', seat: '' },
  ],
});
function mount(components = legs, model: unknown = data()) {
  const surfaces = store(components, model);
  const onAction = vi.fn<(message: A2uiActionMessage) => void>();
  const onValidationError = vi.fn<(error: A2uiErrorMessage) => void>();
  const view = render(
    <Host
      surfaces={surfaces}
      onAction={onAction}
      onValidationError={onValidationError}
    />
  );
  return { surfaces, onAction, onValidationError, view };
}

describe('A2UI child templates', () => {
  it('stamps the template once per item, in list order, reading each item', () => {
    const { view } = mount();
    expect(view.getByText('Paris to Lyon (TGV)')).toBeTruthy();
    expect(view.getByText('Lyon to Nice (TGV)')).toBeTruthy();
    expect(
      view
        .getAllByRole('textbox')
        .map((node) => (node as HTMLInputElement).value)
    ).toEqual(['12A', '']);
    expect(view.getByRole('textbox', { name: 'Paris' })).toBeTruthy();
    expect(view.getAllByRole('button').map((node) => node.textContent)).toEqual(
      ['Lyon', 'Details', 'Nice', 'Details', 'Send']
    );
  });

  it('writes an edit to its own item and leaves the others', () => {
    const { view, surfaces } = mount();
    const second = view.getByRole('textbox', { name: 'Lyon' });
    fireEvent.change(second, { target: { value: '4C' } });
    expect(surfaces.getSnapshot().surfaces[0].dataModel).toEqual({
      carrier: 'TGV',
      legs: [
        { from: 'Paris', to: 'Lyon', seat: '12A' },
        { from: 'Lyon', to: 'Nice', seat: '4C' },
      ],
    });
    // The edited input is the same element after the store publishes.
    expect(view.getByRole('textbox', { name: 'Lyon' })).toBe(second);
    expect(
      (view.getByRole('textbox', { name: 'Paris' }) as HTMLInputElement).value
    ).toBe('12A');
  });

  it('follows the list as the agent adds, changes and removes items, keeping earlier rows mounted', () => {
    const { view, surfaces } = mount();
    const first = view.getByRole('textbox', { name: 'Paris' });
    set(surfaces, '/legs/2', { from: 'Nice', to: 'Rome', seat: '1A' });
    expect(view.getAllByRole('textbox')).toHaveLength(3);
    expect(view.getByText('Nice to Rome (TGV)')).toBeTruthy();
    expect(view.getByRole('textbox', { name: 'Paris' })).toBe(first);
    set(surfaces, '/carrier', 'ICE');
    expect(view.getByText('Paris to Lyon (ICE)')).toBeTruthy();
    set(surfaces, '/legs', [{ from: 'Paris', to: 'Lyon', seat: '12A' }]);
    expect(view.getAllByRole('textbox')).toHaveLength(1);
    set(surfaces, '/legs', []);
    expect(view.queryAllByRole('textbox')).toHaveLength(0);
    expect(view.getByText('Legs')).toBeTruthy();
    set(surfaces, '/legs', 'not a list');
    expect(view.queryAllByRole('textbox')).toHaveLength(0);
  });

  it('sends an action with context from the pressed item, named for the template component', async () => {
    const { view, onAction } = mount(legs, {
      carrier: 'TGV',
      legs: [
        { from: 'Paris', to: 'Lyon', seat: '12A' },
        { from: 'Lyon', to: 'Nice', seat: '4C' },
      ],
    });
    await act(async () => {
      fireEvent.click(view.getByRole('button', { name: 'Nice' }));
    });
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction.mock.calls[0][0].action).toMatchObject({
      name: 'pick',
      sourceComponentId: 'pick',
      context: { from: 'Lyon', seat: '4C' },
    });
    fireEvent.change(view.getByRole('textbox', { name: 'Paris' }), {
      target: { value: '9F' },
    });
    await act(async () => {
      fireEvent.click(view.getByRole('button', { name: 'Lyon' }));
    });
    expect(onAction.mock.calls[1][0].action.context).toEqual({
      from: 'Paris',
      seat: '9F',
    });
  });

  it('does not open a privileged URL for a synthetic press within a template', async () => {
    const { view, onValidationError } = mount();
    await act(async () => {
      fireEvent.click(view.getAllByRole('button', { name: 'Details' })[1]);
    });
    expect(onValidationError.mock.calls[0][0].error.code).toBe(
      'EXPRESSION_ERROR'
    );
  });

  it('blocks a press on a failing item and shows the message on that row only', async () => {
    const { view, onAction, onValidationError } = mount();
    const pick = view.getByRole('button', {
      name: 'Nice',
    }) as HTMLButtonElement;
    expect(pick.disabled).toBe(true);
    expect(
      (view.getByRole('button', { name: 'Lyon' }) as HTMLButtonElement).disabled
    ).toBe(false);
    await act(async () => {
      fireEvent.click(pick);
    });
    expect(onAction).not.toHaveBeenCalled();
    expect(onValidationError).not.toHaveBeenCalled();
    expect(view.getAllByRole('alert').map((node) => node.textContent)).toEqual([
      'Pick a seat',
    ]);
    const failing = view.getByRole('textbox', { name: 'Lyon' });
    expect(failing.getAttribute('aria-invalid')).toBe('true');
    expect(
      view.getByRole('textbox', { name: 'Paris' }).hasAttribute('aria-invalid')
    ).toBe(false);
    fireEvent.change(failing, { target: { value: '4C' } });
    expect(view.queryAllByRole('alert')).toHaveLength(0);
    expect(pick.disabled).toBe(false);
    await act(async () => {
      fireEvent.click(pick);
    });
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('does not let template content outside an item block a press when the list is empty', async () => {
    const { view, onAction } = mount(legs, { carrier: 'TGV', legs: [] });
    await act(async () => {
      fireEvent.click(view.getByRole('button', { name: 'Send' }));
    });
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('stamps a list of plain values and nested templates', () => {
    const view = render(
      <Host
        surfaces={store(
          [
            {
              id: 'root',
              component: 'Column',
              children: { path: '/days', componentId: 'day' },
            },
            { id: 'day', component: 'Card', child: 'body' },
            { id: 'body', component: 'Column', children: ['name', 'stops'] },
            {
              id: 'name',
              component: 'Text',
              text: { '@call': 'formatString', args: { value: '### ${name}' } },
            },
            {
              id: 'stops',
              component: 'Row',
              children: { path: 'stops', componentId: 'stop' },
            },
            { id: 'stop', component: 'Text', text: { '@path': '' } },
          ],
          {
            days: [
              { name: 'Mon', stops: ['Paris', 'Lyon'] },
              { name: 'Tue', stops: ['Nice'] },
              { name: 'Wed' },
            ],
          }
        )}
      />
    );
    const cards = [
      ...view.container.querySelectorAll('.a2ui-card'),
    ] as HTMLElement[];
    expect(cards).toHaveLength(3);
    expect(within(cards[0]).getByRole('heading', { name: 'Mon' })).toBeTruthy();
    expect(within(cards[0]).getByText('Paris')).toBeTruthy();
    expect(within(cards[0]).getByText('Lyon')).toBeTruthy();
    expect(within(cards[1]).getByText('Nice')).toBeTruthy();
    expect(within(cards[1]).queryByText('Paris')).toBeNull();
    expect(within(cards[2]).getByRole('heading', { name: 'Wed' })).toBeTruthy();
  });

  it('rejects a template that names itself', () => {
    expect(() =>
      store(
        [
          {
            id: 'root',
            component: 'Column',
            children: { path: '/tree', componentId: 'root' },
          },
        ],
        { tree: [{}] }
      )
    ).toThrow(/Circular reference/);
  });

  it('renders pending template content when its component arrives', () => {
    const surfaces = store(
      [
        {
          id: 'root',
          component: 'Column',
          children: { path: '/tree', componentId: 'node' },
        },
      ],
      { tree: ['A', 'B'] }
    );
    const view = render(<Host surfaces={surfaces} />);
    expect(view.container.textContent).toBe('');
    act(() =>
      surfaces.apply({
        version: '1.0',
        updateComponents: {
          surfaceId: 's',
          components: [
            { id: 'node', component: 'Text', text: { '@path': '' } },
          ],
        },
      })
    );
    expect(view.container.textContent).toBe('AB');
  });
});
