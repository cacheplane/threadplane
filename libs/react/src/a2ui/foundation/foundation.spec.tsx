import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import {
  act,
  cleanup,
  fireEvent,
  render,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  experimentalFoundationRuntime,
  foundationCatalogId,
} from '@threadplane/a2ui/foundation';
import { createA2uiRuntime } from '@threadplane/a2ui/v1';
import { A2uiV1Surface } from '../v1/index.js';
import {
  experimentalFoundation,
  foundationViews,
  FoundationIcons,
} from './index.js';

afterEach(cleanup);

const path = (name: string) => ({ '@path': '/' + name });
const action = (name: string, context = {}) => ({ event: { name, context } });

function example(
  components: { id: string; component: string; [key: string]: unknown }[],
  dataModel = {},
  readOnly = false
) {
  const send = vi.fn();
  const runtime = createA2uiRuntime({
    ...experimentalFoundationRuntime(),
    send,
    readOnly,
  });
  runtime.apply({
    version: '1.0',
    createSurface: {
      surfaceId: 'sample',
      catalogId: foundationCatalogId,
      dataModel,
      components,
    },
  });
  const ui = render(
    <StrictMode>
      <FoundationIcons value={{ 'custom:app': <span>App icon</span> }}>
        <A2uiV1Surface
          runtime={runtime}
          surfaceId="sample"
          catalogs={{ [foundationCatalogId]: foundationViews }}
        />
      </FoundationIcons>
    </StrictMode>
  );
  const set = (key: string, value: unknown) =>
    act(() => {
      runtime.apply({
        version: '1.0',
        updateDataModel: { surfaceId: 'sample', path: '/' + key, value },
      });
    });
  return { ...ui, send, set, model: () => runtime.model('sample'), runtime };
}

it('preserves layout order, custom icons, formatting and visibility across updates', () => {
  const ui = example(
    [
      {
        id: 'root',
        component: 'Column',
        children: ['row', 'separator', 'photo', 'progress'],
      },
      {
        id: 'row',
        component: 'Row',
        children: ['name', 'state'],
        overflow: 'stack',
      },
      {
        id: 'name',
        component: 'Text',
        text: '**Priority**\n\nReady',
        weight: 2,
      },
      {
        id: 'state',
        component: 'Badge',
        variant: 'large',
        text: '1400',
        child: 'logo',
        visible: path('shown'),
      },
      { id: 'logo', component: 'Icon', icon: 'custom:app' },
      { id: 'separator', component: 'Divider', vertical: true },
      { id: 'photo', component: 'Image', url: path('photo'), altText: 'Room' },
      {
        id: 'progress',
        component: 'ProgressIndicator',
        variant: 'circular',
        value: 42,
      },
    ],
    { shown: true, photo: 'https://example.org/photo.png' }
  );
  expect(ui.getByText('Priority').tagName).toBe('STRONG');
  expect(ui.getByText('App icon')).toBeTruthy();
  expect(ui.getByText('999+')).toBeTruthy();
  expect(ui.getByRole('separator').getAttribute('aria-orientation')).toBe(
    'vertical'
  );
  expect(ui.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('42');
  expect(ui.getByRole('img', { name: 'Room' }).getAttribute('src')).toBe(
    'https://example.org/photo.png'
  );
  ui.set('photo', 'javascript:alert(1)');
  expect(ui.container.querySelector('img[src]')).toBeNull();
  ui.set('shown', false);
  expect(ui.queryByText('App icon')).toBeNull();
  ui.runtime.dispose();
});

it('keeps nested card buttons and banner actions independent', async () => {
  const ui = example(
    [
      {
        id: 'root',
        component: 'Card',
        title: 'Stay',
        children: ['buttons', 'notice'],
        action: action('card'),
      },
      {
        id: 'buttons',
        component: 'ButtonGroup',
        variant: 'connected',
        children: ['open', 'love'],
      },
      {
        id: 'open',
        component: 'Button',
        labelText: 'Open',
        action: action('open'),
      },
      {
        id: 'love',
        component: 'IconButton',
        icon: 'sys-icon-heart',
        tooltip: 'Favorite',
        selected: path('favorite'),
        action: action('love', { favorite: path('favorite') }),
      },
      {
        id: 'notice',
        component: 'Banner',
        text: 'Saved',
        closeButton: true,
        actions: [
          { label: 'Edit', action: action('edit') },
          { label: 'Undo', action: action('undo') },
        ],
      },
    ],
    { favorite: false }
  );
  const press = (name: string) =>
    act(async () => {
      fireEvent.click(ui.getByRole('button', { name }));
    });
  await press('Open');
  await press('Favorite');
  await press('Undo');
  await press('Close');
  expect(ui.queryByText('Saved')).toBeNull();
  await press('Stay');
  expect(ui.send.mock.calls.map(([frame]) => frame.action.name)).toEqual([
    'open',
    'love',
    'undo',
    'card',
  ]);
  expect(ui.send.mock.calls[1][0].action.context.favorite).toBe(true);
  ui.runtime.dispose();
});

it('updates checked and indeterminate together and routes nested selections once', async () => {
  const ui = example(
    [
      {
        id: 'root',
        component: 'Column',
        children: ['accept', 'toggle', 'chips', 'list'],
      },
      {
        id: 'accept',
        component: 'Checkbox',
        label: 'Accept',
        checked: path('checked'),
        indeterminate: path('mixed'),
        action: action('check', {
          checked: path('checked'),
          mixed: path('mixed'),
        }),
      },
      {
        id: 'toggle',
        component: 'Switch',
        label: 'Alerts',
        checked: path('alerts'),
        icon: 'sys-icon-bell',
      },
      {
        id: 'chips',
        component: 'Chips',
        variant: 'filter-multiple',
        options: [
          { label: 'Fast', selected: path('fast'), action: action('filter') },
        ],
      },
      {
        id: 'list',
        component: 'List',
        items: [
          { headline: 'First', disabled: true, action: action('blocked') },
          {
            headline: 'Second',
            selected: path('second'),
            action: action('pick'),
          },
        ],
      },
    ],
    { checked: false, mixed: true, alerts: false, fast: false, second: false }
  );
  const check = ui.getByRole('checkbox') as HTMLInputElement;
  expect(check.indeterminate).toBe(true);
  await act(async () => {
    fireEvent.click(check);
  });
  expect(ui.send.mock.calls[0][0].action.context).toEqual({
    checked: true,
    mixed: false,
  });
  expect(check.indeterminate).toBe(false);
  await act(async () => {
    fireEvent.click(ui.getByRole('switch'));
    fireEvent.click(ui.getByText('Fast'));
    fireEvent.click(ui.getByText('First'));
    fireEvent.click(ui.getByText('Second'));
  });
  expect(ui.model()).toMatchObject({ alerts: true, fast: true, second: true });
  expect(ui.send.mock.calls.map(([frame]) => frame.action.name)).toEqual([
    'check',
    'filter',
    'pick',
  ]);
  ui.runtime.dispose();
});

it('shows a check mark for selected filters and segments without a font', () => {
  const ui = example(
    [
      { id: 'root', component: 'Column', children: ['filter', 'type'] },
      {
        id: 'filter',
        component: 'Chips',
        variant: 'filter-multiple',
        options: [{ label: 'Pool', selected: path('pool'), action: action('filter') }],
      },
      {
        id: 'type',
        component: 'SegmentedButton',
        options: [{ labelText: 'Suite', value: 'suite' }],
        selectedValues: path('room'),
      },
    ],
    { pool: true, room: ['suite'] }
  );
  expect(ui.container.querySelectorAll('button[aria-pressed=true] svg')).toHaveLength(2);
  fireEvent.click(ui.getByRole('button', { name: 'Pool' }));
  expect(ui.container.querySelectorAll('button[aria-pressed=true] svg')).toHaveLength(1);
  ui.runtime.dispose();
});

it('isolates radio groups and retains array wire values for dynamic options and segments', () => {
  const options = [
    { value: 'a', label: 'A' },
    { value: 'b', label: 'B' },
  ];
  const ui = example(
    [
      {
        id: 'root',
        component: 'Column',
        children: ['one', 'two', 'select', 'segments'],
      },
      ...['one', 'two'].map((id) => ({
        id,
        component: 'RadioButton',
        label: id,
        value: path(id),
        options,
      })),
      {
        id: 'select',
        component: 'OptionSelector',
        label: 'Choice',
        options: path('options'),
        selectedValues: path('choices'),
      },
      {
        id: 'segments',
        component: 'SegmentedButton',
        multiSelect: true,
        selectedValues: path('segments'),
        options: [
          { value: 'a', labelText: 'Smaller' },
          { value: 'b', labelText: 'Bigger' },
        ],
      },
    ],
    { one: 'a', two: 'a', choices: [], segments: ['a'], options: [] }
  );
  const select = ui.getByRole('combobox') as HTMLSelectElement;
  expect(select.disabled).toBe(true);
  ui.set('options', options);
  fireEvent.change(select, { target: { value: 'b' } });
  const first = within(ui.getByRole('radiogroup', { name: 'one' }));
  const a = first.getByLabelText('A');
  const b = first.getByLabelText('B');
  fireEvent.click(b);
  fireEvent.keyDown(b, { key: 'ArrowRight', altKey: true });
  expect(ui.model()).toMatchObject({ one: 'b' });
  fireEvent.keyDown(b, { key: 'ArrowRight' });
  expect(document.activeElement).toBe(a);
  expect(ui.model()).toMatchObject({ one: 'a' });
  fireEvent.keyDown(a, { key: 'End' });
  expect(document.activeElement).toBe(b);
  fireEvent.click(ui.getByRole('button', { name: 'Bigger' }));
  expect(ui.model()).toMatchObject({
    one: 'b',
    two: 'a',
    choices: ['b'],
    segments: ['a', 'b'],
  });
  expect(
    (
      within(ui.getByRole('radiogroup', { name: 'two' })).getByLabelText(
        'A'
      ) as HTMLInputElement
    ).checked
  ).toBe(true);
  ui.runtime.dispose();
});

it('distinguishes search composition from submission and connects field errors', async () => {
  const ui = example(
    [
      {
        id: 'root',
        component: 'Column',
        children: ['search', 'field', 'memo'],
      },
      {
        id: 'search',
        component: 'Search',
        inputText: path('query'),
        action: action('find', { q: path('query') }),
      },
      {
        id: 'field',
        component: 'TextField',
        label: 'Code',
        value: path('code'),
        helperText: 'Two letters',
        validationRegexp: '[A-Z]{2}',
        errorText: 'Invalid code',
      },
      {
        id: 'memo',
        component: 'TextField',
        label: 'Memo',
        rows: 50,
        value: 'Notes',
        readOnly: true,
      },
    ],
    { query: '', code: 'AB' }
  );
  const search = ui.getByRole('searchbox');
  fireEvent.compositionStart(search);
  fireEvent.change(search, { target: { value: '東' } });
  fireEvent.keyDown(search, { key: 'Enter', isComposing: true });
  expect(ui.model()?.['query']).toBe('');
  fireEvent.compositionEnd(search, { target: { value: '東京' } });
  expect(ui.send).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.keyDown(search, { key: 'Enter' });
  });
  expect(ui.send).toHaveBeenCalledTimes(1);
  expect(ui.send.mock.calls[0][0].action.context.q).toBe('東京');
  const code = ui.getByRole('textbox', { name: 'Code' });
  fireEvent.change(code, { target: { value: 'Z' } });
  expect(code.getAttribute('aria-invalid')).toBe('true');
  expect(ui.getByText('Invalid code').id).toBe(
    code.getAttribute('aria-describedby')
  );
  ui.set('code', 'UK');
  expect(ui.getByRole('textbox', { name: 'Code' })).toBe(code);
  expect(code.hasAttribute('aria-invalid')).toBe(false);
  expect(ui.getByText('Two letters').id).toBe(
    code.getAttribute('aria-describedby')
  );
  const memo = ui.getByRole('textbox', { name: 'Memo' }) as HTMLTextAreaElement;
  expect(memo.readOnly).toBe(true);
  expect(memo.rows).toBe(20);
  ui.runtime.dispose();
});

it('keeps ISO dates, minute precision and a single vertical thumb', () => {
  const ui = example(
    [
      {
        id: 'root',
        component: 'Column',
        children: ['dates', 'time', 'slider'],
      },
      {
        id: 'dates',
        component: 'Datepicker',
        label: 'Stay',
        variant: 'range-picker',
        value: path('start'),
        endDate: path('end'),
        minDate: '2026-01-01',
      },
      {
        id: 'time',
        component: 'Timepicker',
        label: 'Departure',
        variant: 'input',
        value: path('time'),
      },
      {
        id: 'slider',
        component: 'Slider',
        orientation: 'vertical',
        variant: 'discrete',
        value: path('stars'),
        min: 0,
        max: 5,
        step: 1,
      },
    ],
    { start: '2026-03-01', end: '2026-03-04', time: '12:45', stars: 3 }
  );
  const dates = ui.container.querySelectorAll('input[type=date]');
  fireEvent.change(dates[0], { target: { value: '2026-03-05' } });
  expect(ui.model()?.['start']).toBe('2026-03-01');
  fireEvent.change(dates[1], { target: { value: '2026-03-08' } });
  fireEvent.change(ui.getByLabelText('Departure'), {
    target: { value: '01:20' },
  });
  const slider = ui.getByRole('slider');
  expect(slider.getAttribute('aria-orientation')).toBe('vertical');
  fireEvent.change(slider, { target: { value: '4' } });
  expect(ui.model()).toMatchObject({
    end: '2026-03-08',
    time: '13:20',
    stars: 4,
  });
  ui.runtime.dispose();
});

it('limits date range draft feedback to the edited field', () => {
  const ui = example(
    [
      {
        id: 'root',
        component: 'Datepicker',
        variant: 'range-input',
        label: 'Stay',
        value: path('start'),
        endDate: path('end'),
      },
    ],
    { start: '2026-03-01', end: '2026-03-04' }
  );
  const start = ui.getByLabelText('Stay start');
  const end = ui.getByLabelText('Stay end');
  fireEvent.change(end, { target: { value: '2026-02-28' } });
  expect(end.getAttribute('aria-invalid')).toBe('true');
  expect(end.getAttribute('aria-describedby')).toBe(ui.getByRole('alert').id);
  expect(start.hasAttribute('aria-invalid')).toBe(false);
  expect(start.hasAttribute('aria-describedby')).toBe(false);
  fireEvent.blur(end);
  expect(end.hasAttribute('aria-invalid')).toBe(false);
  expect(ui.queryByRole('alert')).toBeNull();
  ui.runtime.dispose();
});

it('supports keyboard-editable dial choices and validates date text before committing', () => {
  const ui = example(
    [
      { id: 'root', component: 'Row', children: ['date', 'time'] },
      {
        id: 'date',
        component: 'Datepicker',
        variant: 'input',
        label: 'Travel date',
        value: path('date'),
      },
      {
        id: 'time',
        component: 'Timepicker',
        variant: 'dial',
        label: 'Travel time',
        is24Hour: true,
        value: path('time'),
      },
    ],
    { date: '2026-02-28', time: '16:05' }
  );
  const date = ui.getByRole('textbox', { name: 'Travel date' });
  fireEvent.change(date, { target: { value: '2026-02-29' } });
  expect(ui.model()?.['date']).toBe('2026-02-28');
  fireEvent.change(date, { target: { value: '2028-02-29' } });
  fireEvent.click(ui.getByRole('button', { name: '23' }));
  fireEvent.click(ui.getByRole('button', { name: '55' }));
  expect(ui.model()).toEqual({ date: '2028-02-29', time: '23:55' });
  ui.runtime.dispose();
});

it('leaves controls and action slots inert in read-only history', () => {
  const ui = example(
    [
      {
        id: 'root',
        component: 'Column',
        children: ['save', 'search', 'choice', 'busy'],
      },
      {
        id: 'save',
        component: 'Button',
        labelText: 'Save',
        action: action('save'),
      },
      {
        id: 'search',
        component: 'Search',
        inputText: path('q'),
        action: action('search'),
      },
      {
        id: 'choice',
        component: 'Chips',
        variant: 'assist',
        options: [{ label: 'Pick', action: action('pick') }],
      },
      { id: 'busy', component: 'ProgressIndicator', behavior: 'indeterminate' },
    ],
    { q: 'Look' },
    true
  );
  const progress = ui.getByRole('progressbar');
  expect(progress.hasAttribute('aria-valuenow')).toBe(false);
  expect(progress.getAttribute('aria-busy')).toBe('true');
  for (const button of ui.getAllByRole('button')) {
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button);
  }
  const input = ui.getByRole('searchbox') as HTMLInputElement;
  expect(input.readOnly).toBe(true);
  fireEvent.change(input, { target: { value: 'Edited' } });
  expect(ui.model()).toEqual({ q: 'Look' });
  expect(ui.send).not.toHaveBeenCalled();
  ui.runtime.dispose();
});

it('hydrates the opt-in registry with an override and keeps the same labelled control', () => {
  const feature = experimentalFoundation({
    Text: ({ node }) => <strong>{String(node.props['text'])}</strong>,
  });
  const runtime = createA2uiRuntime(feature.runtime);
  runtime.apply({
    version: '1.0',
    createSurface: {
      surfaceId: 'hydrate',
      catalogId: foundationCatalogId,
      dataModel: { note: 'On time' },
      components: [
        { id: 'root', component: 'Column', children: ['title', 'field'] },
        { id: 'title', component: 'Text', text: 'Travel' },
        {
          id: 'field',
          component: 'TextField',
          label: 'Notes',
          value: path('note'),
        },
      ],
    },
  });
  const surface = (
    <A2uiV1Surface
      surfaceId="hydrate"
      runtime={runtime}
      catalogs={feature.catalogs}
    />
  );
  const container = document.createElement('div');
  document.body.appendChild(container);
  container.innerHTML = renderToString(surface);
  const input = container.querySelector('input');
  expect(container.querySelector('strong')?.textContent).toBe('Travel');
  const ui = render(surface, { container, hydrate: true });
  expect(ui.getByLabelText('Notes')).toBe(input);
  fireEvent.change(ui.getByLabelText('Notes'), {
    target: { value: 'Delayed' },
  });
  expect(runtime.model('hydrate')?.['note']).toBe('Delayed');
  ui.unmount();
  runtime.dispose();
});
