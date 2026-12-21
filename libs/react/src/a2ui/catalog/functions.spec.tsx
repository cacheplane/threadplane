import { Host, store } from '../../../test/a2ui.js';
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type A2uiActionMessage } from '@threadplane/content/a2ui';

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
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const text = (value: string) => ({ '@call': 'formatString', args: { value } });
const button = (
  id: string,
  label: string,
  functionCall: unknown,
  extra: Record<string, unknown> = {}
) => [
  {
    id,
    component: 'Button',
    child: `${id}Label`,
    action: { functionCall },
    ...extra,
  },
  { id: `${id}Label`, component: 'Text', text: label },
];
const pressable = (node: HTMLElement) => !(node as HTMLButtonElement).disabled;

describe('A2UI function-call props', () => {
  it('shows a computed prop and follows the data model', () => {
    const surfaces = store(
      [
        { id: 'root', component: 'Column', children: ['line', 'name'] },
        {
          id: 'line',
          component: 'Text',
          text: text(
            "${/n} ${pluralize(value:${/n}, one:'night', other:'nights')} for ${/guest}"
          ),
        },
        {
          id: 'name',
          component: 'TextField',
          label: 'Guest',
          value: { '@path': '/guest' },
        },
      ],
      { n: 1, guest: 'Ada' }
    );
    const view = render(
      <StrictMode>
        <Host surfaces={surfaces} />
      </StrictMode>
    );
    expect(view.getByText('1 night for Ada')).toBeTruthy();
    fireEvent.change(view.getByRole('textbox', { name: 'Guest' }), {
      target: { value: 'Grace' },
    });
    expect(view.getByText('1 night for Grace')).toBeTruthy();
    act(() =>
      surfaces.apply({
        version: '1.0',
        updateDataModel: { surfaceId: 's', path: '/n', value: 3 },
      })
    );
    expect(view.getByText('3 nights for Grace')).toBeTruthy();
  });

  it('leaves out a label whose binding has no value, and fixes an input given a computed value', () => {
    const surfaces = store(
      [
        { id: 'root', component: 'Column', children: ['ref', 'tabs'] },
        {
          id: 'ref',
          component: 'TextField',
          label: { '@path': '/missing' },
          placeholder: 'Reference',
          value: text('LYS-${/n}'),
        },
        {
          id: 'tabs',
          component: 'Tabs',
          tabs: [{ title: text('Leg ${/n}'), child: 'body' }],
        },
        {
          id: 'body',
          component: 'ChoicePicker',
          label: 'Seat',
          value: { '@path': '/seat' },
          options: [{ label: text('Row ${/n}'), value: 'a' }],
        },
      ],
      { n: 7, seat: [] }
    );
    const view = render(<Host surfaces={surfaces} />);
    const input = view.getByPlaceholderText('Reference') as HTMLInputElement;
    expect(input.value).toBe('LYS-7');
    expect(input.readOnly).toBe(true);
    expect(input.getAttribute('aria-label')).toBe('Text');
    expect(view.getByRole('tab', { name: 'Leg 7' })).toBeTruthy();
    expect(view.getByRole('radio', { name: 'Row 7' })).toBeTruthy();
  });

  it('resolves function calls in an event action context', () => {
    const onAction = vi.fn<(message: A2uiActionMessage) => void>();
    const surfaces = store(
      [
        {
          id: 'root',
          component: 'Button',
          child: 'l',
          action: {
            event: { name: 'book', context: { line: text('Hi ${/guest}') } },
          },
        },
        { id: 'l', component: 'Text', text: 'Book' },
      ],
      { guest: 'Ada' }
    );
    const view = render(<Host surfaces={surfaces} onAction={onAction} />);
    fireEvent.click(view.getByRole('button', { name: 'Book' }));
    expect(onAction.mock.calls[0][0].action.context).toEqual({
      line: 'Hi Ada',
    });
  });
});

describe('A2UI function-call actions', () => {
  const page = (...buttons: ReturnType<typeof button>[]) => [
    {
      id: 'root',
      component: 'Column',
      children: ['name', ...buttons.map(([item]) => item.id)],
    },
    {
      id: 'name',
      component: 'TextField',
      label: 'Guest',
      value: { '@path': '/guest' },
      '@checks': [
        {
          condition: {
            '@call': 'required',
            args: { value: { '@path': '/guest' } },
          },
          message: 'Required',
        },
      ],
    },
    ...buttons.flat(),
  ];

  const local = {
    '@call': 'share',
    args: { guest: { '@path': '/guest' }, line: text('Hi ${/guest}') },
  };
  const openUrl = (url: unknown) => ({ '@call': 'openUrl', args: { url } });
  const localActions = { share: { path: '/shared', update: () => true } };

  it('requires a trusted gesture before calling a registered local function', async () => {
    const update = vi.fn(() => true);
    const surfaces = store(
      page(button('share', 'Share', local)),
      { guest: 'Ada' },
      { localActions: { share: { path: '/shared', update } } }
    );
    const onAction = vi.fn();
    const view = render(<Host surfaces={surfaces} onAction={onAction} />);
    fireEvent.change(view.getByRole('textbox'), { target: { value: 'Grace' } });
    const share = view.getByRole('button', { name: 'Share' });
    expect(pressable(share)).toBe(true);
    await act(async () => {
      fireEvent.click(share);
    });
    expect(update).not.toHaveBeenCalled();
    expect(onAction).not.toHaveBeenCalled();
    expect(surfaces.runtime.model('s')).toEqual({ guest: 'Grace' });
  });

  it('scopes registered function handlers to one runtime', () => {
    const components = page(button('share', 'Share', local));
    const surfaces = store(components, { guest: 'Ada' }, { localActions });
    expect(() => store(components, { guest: 'Ada' })).toThrow(
      /Unrecognized function/
    );
    expect(
      pressable(render(<Host surfaces={surfaces} />).getByRole('button'))
    ).toBe(true);
  });

  it('allows an unrelated action while rendering an invalid input', () => {
    const surfaces = store(
      page(button('share', 'Share', local)),
      { guest: '' },
      { localActions }
    );
    const view = render(<Host surfaces={surfaces} />);
    expect(view.getByRole('alert').textContent).toBe('Required');
    expect(pressable(view.getByRole('button'))).toBe(true);
  });

  it('rejects unknown and malformed functions, including inherited object names', () => {
    for (const call of [
      { '@call': 'launch', args: {} },
      { '@call': 'toString', args: {} },
      { args: {} },
    ]) {
      expect(() =>
        store(page(button('bad', 'Bad', call)), { guest: '' })
      ).toThrow();
    }
  });

  it('disables just the function button whose check fails', () => {
    const checks = {
      '@checks': [
        {
          condition: {
            '@call': 'required',
            args: { value: { '@path': '/guest' } },
          },
          message: 'Required',
        },
      ],
    };
    const surfaces = store(
      page(
        button('share', 'Share', local),
        button('gated', 'Gated', local, checks)
      ),
      { guest: '' },
      { localActions }
    );
    const view = render(<Host surfaces={surfaces} />);
    expect(pressable(view.getByRole('button', { name: 'Share' }))).toBe(true);
    const gated = view.getByRole('button', { name: 'Gated' });
    expect(pressable(gated)).toBe(false);
    fireEvent.change(view.getByRole('textbox'), { target: { value: 'Ada' } });
    expect(pressable(gated)).toBe(true);
  });

  it('blocks synthetic openUrl actions and reports each denial without its target', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const onValidationError = vi.fn();
    const urls = [
      'https://example.test/t/Ada',
      'mailto:ada@example.test',
      'tel:+15550100',
      '/trips',
    ];
    const surfaces = store(
      page(...urls.map((url, i) => button('u' + i, 'Link ' + i, openUrl(url)))),
      { guest: 'Ada' }
    );
    const view = render(
      <Host surfaces={surfaces} onValidationError={onValidationError} />
    );
    for (const target of view.getAllByRole('button'))
      await act(async () => {
        fireEvent.click(target);
      });
    expect(open).not.toHaveBeenCalled();
    expect(onValidationError).toHaveBeenCalledTimes(urls.length);
    for (const [frame] of onValidationError.mock.calls) {
      expect(frame.error.code).toBe('EXPRESSION_ERROR');
      expect(JSON.stringify(frame)).not.toContain('example.test');
    }
  });

  it('never opens a script, data or missing address', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const urls = [
      'javascript:alert(1)',
      ' JavaScript:alert(1)',
      'data:text/html,<p>x</p>',
      'vbscript:x',
      'file:///etc/hosts',
      'http://[bad',
      '',
      '  ',
      { '@path': '/nope' },
    ];
    const surfaces = store(
      page(
        ...urls.map((_, i) =>
          button('u' + i, 'Link ' + i, openUrl({ '@path': '/urls/' + i }))
        )
      ),
      { guest: 'Ada', urls }
    );
    const view = render(<Host surfaces={surfaces} />);
    for (const target of view.getAllByRole('button'))
      await act(async () => {
        fireEvent.click(target);
      });
    expect(open).not.toHaveBeenCalled();
  });

  it('server renders a registered openUrl action enabled in a live surface and disabled during replay', () => {
    const surfaces = store(page(button('web', 'Web', openUrl('/trips'))), {
      guest: 'Ada',
    });
    expect(renderToString(<Host surfaces={surfaces} />)).not.toContain(
      'disabled'
    );
    expect(
      renderToString(<Host surfaces={surfaces} editable={false} />)
    ).toContain('disabled');
  });

  it('does not let applications replace the built-in openUrl', () => {
    expect(() =>
      store([], {}, { localActions: { openUrl: localActions.share } })
    ).toThrow(/Invalid local action/);
  });

  it('still opens a Modal when its trigger has a function-call action', async () => {
    const surfaces = store(
      [
        { id: 'root', component: 'Modal', trigger: 'open', content: 'body' },
        ...button('open', 'Details', local),
        { id: 'body', component: 'Text', text: 'Inside' },
      ],
      { guest: 'Ada' },
      { localActions }
    );
    const view = render(<Host surfaces={surfaces} />);
    const trigger = view.getByRole('button', { name: 'Details' });
    await act(async () => {
      fireEvent.click(trigger);
    });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(view.getByRole('dialog').textContent).toContain('Inside');
  });
});
