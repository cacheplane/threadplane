import { TestBed } from '@angular/core/testing';
import {
  experimentalFoundationRuntime,
  foundationCatalogId,
} from '@threadplane/a2ui/foundation';
import { createA2uiRuntime } from '@threadplane/a2ui/v1';
import { expect, it, vi } from 'vitest';
import {
  experimentalFoundation,
  FOUNDATION_ICONS,
  foundationViews,
} from '../foundation/public-api';
import { A2uiV1SurfaceComponent } from './public-api';

const path = (key: string) => ({ '@path': '/' + key });
const action = (name: string, context = {}) => ({ event: { name, context } });

it('opts in to all Foundation entries and isolates overrides to one registry', () => {
  const extension = experimentalFoundation({ Slider: foundationViews.Button });
  const views = extension.catalogs[foundationCatalogId];
  expect(Object.keys(views)).toHaveLength(26);
  expect(views['Slider']).toBe(foundationViews.Button);
  expect(views['TextField']).toBe(foundationViews.TextField);
  expect(experimentalFoundation().catalogs[foundationCatalogId]['Slider']).toBe(
    foundationViews.Slider
  );
});

function mount(
  components: Record<string, unknown>[],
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
  TestBed.configureTestingModule({
    providers: [
      { provide: FOUNDATION_ICONS, useValue: { 'custom:mark': 'M0 0L4 4' } },
    ],
  });
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 'sample');
  fixture.componentRef.setInput('catalogs', {
    [foundationCatalogId]: foundationViews,
  });
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => {
    const element = host.querySelector<T>(selector);
    if (!element)
      throw new Error('Expected ' + selector + ' in ' + host.innerHTML);
    return element;
  };
  const set = (name: string, value: unknown) => {
    runtime.apply({
      version: '1.0',
      updateDataModel: { surfaceId: 'sample', path: '/' + name, value },
    });
    fixture.detectChanges();
  };
  const edit = (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  };
  const click = (selector: string) => {
    find(selector).click();
    fixture.detectChanges();
  };
  return {
    fixture,
    host,
    find,
    set,
    edit,
    click,
    send,
    runtime,
    model: () => runtime.model('sample'),
  };
}

it('keeps visible children in order, renders Markdown and custom icons and rechecks media URLs', () => {
  const ui = mount(
    [
      {
        id: 'root',
        component: 'Column',
        padding: 'roomy',
        children: ['row', 'line', 'photo', 'progress'],
      },
      {
        id: 'row',
        component: 'Row',
        overflow: 'stack',
        children: ['name', 'badge'],
      },
      {
        id: 'name',
        component: 'Text',
        text: '**Priority**\n\nReady',
        weight: 2,
      },
      {
        id: 'badge',
        component: 'Badge',
        variant: 'large',
        child: 'mark',
        text: '1000',
        visible: path('shown'),
      },
      { id: 'mark', component: 'Icon', icon: 'custom:mark' },
      { id: 'line', component: 'Divider', vertical: true },
      {
        id: 'photo',
        component: 'Image',
        url: path('photo'),
        altText: 'Room',
        size: 'medium',
      },
      {
        id: 'progress',
        component: 'ProgressIndicator',
        variant: 'circular',
        value: 42,
      },
    ],
    { shown: true, photo: '/room.jpg' }
  );
  expect(ui.find('strong').textContent).toBe('Priority');
  expect(ui.find('.stack render-element').style.flexGrow).toBe('2');
  expect(ui.find('[data-a2ui-id=mark] path').getAttribute('d')).toBe(
    'M0 0L4 4'
  );
  expect(ui.find('.badge').textContent).toContain('999+');
  expect(ui.find('[role=separator]').getAttribute('aria-orientation')).toBe(
    'vertical'
  );
  expect(ui.find('[role=progressbar]').getAttribute('aria-valuenow')).toBe(
    '42'
  );
  expect(ui.find<HTMLImageElement>('img').alt).toBe('Room');
  ui.set('photo', 'javascript:alert(1)');
  expect(ui.host.querySelector('img')).toBeNull();
  ui.set('shown', false);
  expect(ui.host.querySelector('.badge')).toBeNull();
  ui.runtime.dispose();
});

it('keeps dialog descriptions local to each mounted surface', () => {
  const ui = mount([
    { id: 'root', component: 'Dialog', supportingText: 'Review details', open: false },
  ]);
  const other = TestBed.createComponent(A2uiV1SurfaceComponent);
  other.componentRef.setInput('runtime', ui.runtime);
  other.componentRef.setInput('surfaceId', 'sample');
  other.componentRef.setInput('catalogs', { [foundationCatalogId]: foundationViews });
  other.detectChanges();
  const descriptions = [ui.host, other.nativeElement as HTMLElement].map(host => {
    const dialog = host.querySelector('dialog')!;
    const id = dialog.getAttribute('aria-describedby');
    expect(id).toBeTruthy();
    expect(dialog.querySelector('p')?.id).toBe(id);
    return id;
  });
  expect(descriptions[0]).not.toBe(descriptions[1]);
  ui.runtime.dispose();
});

it('dispatches nested card, group and banner actions independently', async () => {
  const ui = mount(
    [
      {
        id: 'root',
        component: 'Card',
        title: 'Stay',
        children: ['group', 'banner'],
        action: action('stay'),
      },
      {
        id: 'group',
        component: 'ButtonGroup',
        variant: 'connected',
        children: ['open', 'favorite'],
      },
      {
        id: 'open',
        component: 'Button',
        labelText: 'Open',
        variant: 'outlined',
        action: action('open'),
      },
      {
        id: 'favorite',
        component: 'IconButton',
        tooltip: 'Save',
        icon: 'sys-icon-heart',
        selected: path('favorite'),
        action: action('save', { favorite: path('favorite') }),
      },
      {
        id: 'banner',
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
  ui.click('[aria-label=Open]');
  ui.click('[aria-label=Save]');
  expect(ui.find('[aria-label=Save]').getAttribute('aria-pressed')).toBe(
    'true'
  );
  ui.click('aside div button:nth-child(2)');
  ui.click('aside > button');
  expect(ui.host.querySelector('aside')).toBeNull();
  ui.click('[aria-label=Stay]');
  await ui.fixture.whenStable();
  expect(ui.send.mock.calls.map(([frame]) => frame.action.name)).toEqual([
    'open',
    'save',
    'undo',
    'stay',
  ]);
  expect(ui.send.mock.calls[1][0].action.context).toEqual({ favorite: true });
  ui.runtime.dispose();
});

it('commits checkbox fields together and routes nested actions after writes', async () => {
  const ui = mount(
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
            supportingText: 'Summary',
            selected: path('second'),
            action: action('pick', { second: path('second') }),
          },
        ],
      },
    ],
    { checked: false, mixed: true, alerts: false, fast: false, second: false }
  );
  const check = ui.find<HTMLInputElement>('[aria-label=Accept]');
  expect(check.indeterminate).toBe(true);
  ui.click('[data-a2ui-id=accept] label');
  expect(check.indeterminate).toBe(false);
  ui.click('[role=switch]');
  ui.click('[data-a2ui-id=chips] button');
  ui.click('li:first-child button');
  ui.click('li:last-child button');
  await ui.fixture.whenStable();
  expect(ui.model()).toMatchObject({ alerts: true, fast: true, second: true });
  expect(ui.send.mock.calls.map(([frame]) => frame.action.name)).toEqual([
    'check',
    'filter',
    'pick',
  ]);
  expect(ui.send.mock.calls[0][0].action.context).toEqual({
    checked: true,
    mixed: false,
  });
  expect(ui.send.mock.calls[2][0].action.context).toEqual({ second: true });
  ui.runtime.dispose();
});

it('keeps static list rows out of button navigation', () => {
  const ui = mount([
    {
      id: 'root',
      component: 'List',
      items: [
        { headline: 'Lisbon', supportingText: 'Portugal' },
        { headline: 'Book', action: action('book') },
      ],
    },
  ]);
  expect(ui.find('li:first-child').textContent).toContain('Lisbon');
  expect(ui.host.querySelector('li:first-child button')).toBeNull();
  expect(ui.find('li:last-child button').textContent).toContain('Book');
  ui.runtime.dispose();
});

it('leaves selections intact when a single-filter chip only sends an action', async () => {
  const ui = mount(
    [{
      id: 'root',
      component: 'Chips',
      variant: 'filter-single',
      options: [
        { label: 'Pool', selected: path('pool') },
        { label: 'More', action: action('more') },
      ],
    }],
    { pool: true }
  );
  ui.click('button:last-child');
  await ui.fixture.whenStable();
  expect(ui.send).toHaveBeenCalledTimes(1);
  expect(ui.model()?.['pool']).toBe(true);
  ui.runtime.dispose();
});

it('uses the corresponding foreground token for a custom selection accent', () => {
  const ui = mount([
    {
      id: 'root', component: 'Chips', selectionColor: 'sys-color-danger',
      options: [{ label: 'Urgent', selected: true }],
    },
  ]);
  const style = ui.find('[role=group]').style;
  expect(style.getPropertyValue('--on-accent')).toBe('var(--a2ui-danger-foreground, #fff)');
  ui.runtime.dispose();
});

it('shows a check mark for selected filters and segments without a font', () => {
  const ui = mount(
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
  expect(ui.host.querySelectorAll('button[aria-pressed=true] svg')).toHaveLength(2);
  ui.click('a2ui-foundation-chips button');
  expect(ui.host.querySelectorAll('button[aria-pressed=true] svg')).toHaveLength(1);
  ui.runtime.dispose();
});

it('isolates radio arrow keys and retains selected arrays for dynamic options and segments', () => {
  const options = [
    { value: 'a', label: 'A' },
    { value: 'b', label: 'B' },
  ];
  const ui = mount(
    [
      {
        id: 'root',
        component: 'Column',
        children: ['one', 'two', 'choice', 'segments'],
      },
      ...['one', 'two'].map((id) => ({
        id,
        component: 'RadioButton',
        label: id,
        options,
        value: path(id),
      })),
      {
        id: 'choice',
        component: 'OptionSelector',
        label: 'Choice',
        options: path('options'),
        selectedValues: path('choices'),
      },
      {
        id: 'segments',
        component: 'SegmentedButton',
        multiSelect: true,
        options: [
          { value: 'a', labelText: 'Small' },
          { value: 'b', labelText: 'Large' },
        ],
        selectedValues: path('segments'),
      },
    ],
    { one: 'a', two: 'a', options: [], choices: [], segments: ['a'] }
  );
  const select = ui.find<HTMLSelectElement>('select');
  expect(select.disabled).toBe(true);
  ui.set('options', options);
  select.value = 'b';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  const first = ui.find('[data-a2ui-id=one] input');
  const shortcut = new KeyboardEvent('keydown', {
    key: 'ArrowLeft', altKey: true, cancelable: true, bubbles: true,
  });
  first.dispatchEvent(shortcut);
  expect(shortcut.defaultPrevented).toBe(false);
  expect(ui.model()?.['one']).toBe('a');
  first.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
  );
  ui.click('[aria-label=Large]');
  expect(ui.model()).toMatchObject({
    one: 'b',
    two: 'a',
    choices: ['b'],
    segments: ['a', 'b'],
  });
  expect(ui.find<HTMLInputElement>('[data-a2ui-id=two] input').checked).toBe(
    true
  );
  expect(document.activeElement).toBe(
    ui.find('[data-a2ui-id=one] label:last-child input')
  );
  ui.runtime.dispose();
});

it('preserves text composition, submits search once and shows a validation message alongside the helper', async () => {
  const ui = mount(
    [
      { id: 'root', component: 'Column', children: ['search', 'code', 'memo'] },
      {
        id: 'search',
        component: 'Search',
        inputText: path('query'),
        action: action('find', { q: path('query') }),
      },
      {
        id: 'code',
        component: 'TextField',
        value: path('code'),
        label: 'Code',
        helperText: 'Two letters',
        validationRegexp: '[A-Z]{2}',
        errorText: 'Invalid code',
        action: action('valid'),
      },
      {
        id: 'memo',
        component: 'TextField',
        rows: 50,
        value: 'Notes',
        readOnly: true,
      },
    ],
    { query: '', code: 'AB' }
  );
  const search = ui.find<HTMLInputElement>('input[type=search]');
  search.dispatchEvent(new Event('compositionstart'));
  ui.edit(search, '東');
  search.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', isComposing: true })
  );
  expect(ui.model()?.['query']).toBe('');
  ui.set('query', 'Incoming');
  expect(search.value).toBe('東');
  search.value = '東京';
  search.dispatchEvent(new Event('compositionend'));
  search.dispatchEvent(new Event('input'));
  ui.fixture.detectChanges();
  search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  const code = ui.find<HTMLInputElement>('input[aria-label=Code]');
  ui.edit(code, 'Z');
  expect(code.getAttribute('aria-invalid')).toBe('true');
  expect(code.getAttribute('aria-description')).toContain('Two letters');
  expect(ui.find('[role=alert]').textContent).toContain('Invalid code');
  expect(ui.find<HTMLTextAreaElement>('textarea').rows).toBe(20);
  expect(ui.find<HTMLTextAreaElement>('textarea').readOnly).toBe(true);
  await ui.fixture.whenStable();
  expect(ui.send).toHaveBeenCalledTimes(1);
  expect(ui.send.mock.calls[0][0].action.context).toEqual({ q: '東京' });
  ui.runtime.dispose();
});

it('round trips dates, 12 hour time and a discrete vertical slider without timezone shifts', () => {
  const ui = mount(
    [
      { id: 'root', component: 'Column', children: ['stay', 'time', 'rating'] },
      {
        id: 'stay',
        component: 'Datepicker',
        variant: 'range-picker',
        label: 'Stay',
        value: path('start'),
        endDate: path('end'),
        minDate: '2026-02-01',
        maxDate: '2026-03-30',
      },
      {
        id: 'time',
        component: 'Timepicker',
        label: 'Arrival',
        value: path('time'),
      },
      {
        id: 'rating',
        component: 'Slider',
        orientation: 'vertical',
        variant: 'discrete',
        value: path('stars'),
        min: 1,
        max: 5,
        step: 1,
      },
    ],
    { start: '2026-03-02', end: '2026-03-06', time: '15:00', stars: 3 }
  );
  const start = ui.find<HTMLInputElement>('input[aria-label="Stay start"]');
  expect(start.max).toBe('2026-03-06');
  ui.edit(start, '2026-03-07');
  expect(ui.model()?.['start']).toBe('2026-03-02');
  ui.edit(start, '2026-03-05');
  ui.edit(ui.find('input[aria-label="Stay end"]'), '2026-03-08');
  ui.edit(ui.find('[aria-label=Arrival]'), '01:20');
  const slider = ui.find<HTMLInputElement>('input[type=range]');
  ui.edit(slider, '4');
  expect(slider.getAttribute('aria-orientation')).toBe('vertical');
  expect(ui.model()).toMatchObject({
    start: '2026-03-05',
    end: '2026-03-08',
    time: '13:20',
    stars: 4,
  });
  ui.click('.dial button:nth-child(3)');
  ui.click('.dial button:nth-child(6)');
  expect(ui.model()?.['time']).toBe('14:25');
  ui.runtime.dispose();
});

it('validates manual date and 24 hour time drafts before committing', () => {
  const ui = mount(
    [
      {
        id: 'root',
        component: 'Row',
        overflow: 'wrap',
        children: ['date', 'time'],
      },
      {
        id: 'date',
        component: 'Datepicker',
        variant: 'input',
        label: 'Date',
        value: path('date'),
      },
      {
        id: 'time',
        component: 'Timepicker',
        variant: 'input',
        is24Hour: true,
        label: 'Time',
        value: path('time'),
      },
    ],
    { date: '2026-02-08', time: '13:20' }
  );
  const date = ui.find<HTMLInputElement>('[aria-label=Date]');
  const time = ui.find<HTMLInputElement>('[aria-label=Time]');
  expect(ui.host.querySelector('select,.dial')).toBeNull();
  ui.edit(date, '2026-02-29');
  ui.edit(time, '24:10');
  expect(ui.host.querySelectorAll('[aria-invalid=true]')).toHaveLength(2);
  expect(ui.model()).toMatchObject({ date: '2026-02-08', time: '13:20' });
  ui.edit(date, '2028-02-29');
  ui.edit(time, '23:59');
  expect(ui.model()).toMatchObject({ date: '2028-02-29', time: '23:59' });
  expect(ui.host.querySelector('[aria-invalid=true]')).toBeNull();
  ui.runtime.dispose();
});

it('applies supplied colors and insets, writes banner visibility and exposes indeterminate progress', () => {
  const ui = mount(
    [
      {
        id: 'root',
        component: 'Column',
        children: ['notice', 'progress', 'line', 'slider'],
      },
      {
        id: 'notice',
        component: 'Banner',
        text: 'Loading',
        visible: path('shown'),
        closeButton: true,
        containerColor: 'sys-color-info',
      },
      {
        id: 'progress',
        component: 'ProgressIndicator',
        behavior: 'indeterminate',
      },
      { id: 'line', component: 'Divider', variant: 'middle-inset' },
      {
        id: 'slider',
        component: 'Slider',
        min: -20,
        max: 20,
        value: path('level'),
        variant: 'centered',
      },
    ],
    { shown: true, level: -10 }
  );
  expect(ui.find('aside').style.backgroundColor).toContain('--a2ui-info');
  expect(ui.find('[role=progressbar]').hasAttribute('aria-valuenow')).toBe(
    false
  );
  expect(ui.find('[role=progressbar]').getAttribute('aria-busy')).toBe('true');
  expect(ui.find('[role=separator]').classList.contains('middle')).toBe(true);
  const track = ui.find('.a2ui-foundation-track');
  expect(track.style.getPropertyValue('--start')).toBe('25%');
  expect(track.style.getPropertyValue('--end')).toBe('50%');
  ui.click('[aria-label=Close]');
  expect(ui.model()?.['shown']).toBe(false);
  expect(ui.host.querySelector('aside')).toBeNull();
  ui.runtime.dispose();
});

it('keeps historical controls inert and accepts incoming model updates', () => {
  const ui = mount(
    [
      {
        id: 'root',
        component: 'Column',
        children: ['switch', 'button', 'field', 'list'],
      },
      {
        id: 'switch',
        component: 'Switch',
        label: 'Alerts',
        checked: path('enabled'),
        action: action('toggle'),
      },
      {
        id: 'button',
        component: 'Button',
        selected: path('enabled'),
        labelText: 'Save',
        action: action('save'),
      },
      {
        id: 'field',
        component: 'TextField',
        label: 'Name',
        value: path('name'),
      },
      {
        id: 'list',
        component: 'List',
        items: [
          {
            headline: 'Alerts',
            selected: path('enabled'),
            action: action('item'),
          },
        ],
      },
    ],
    { enabled: false, name: 'A' },
    true
  );
  const toggle = ui.find<HTMLInputElement>('[role=switch]');
  expect(toggle.disabled).toBe(true);
  expect(ui.find<HTMLInputElement>('[aria-label=Name]').readOnly).toBe(true);
  ui.click('[aria-label=Save]');
  expect(ui.host.querySelector('li button')).toBeNull();
  ui.click('li');
  expect(ui.model()?.['enabled']).toBe(false);
  expect(ui.send).not.toHaveBeenCalled();
  ui.set('enabled', true);
  expect(toggle.checked).toBe(true);
  ui.runtime.dispose();
});
