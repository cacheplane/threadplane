import assert from 'node:assert/strict';

const path = (key) => ({ '@path': '/' + key });
const event = (name, context = {}) => ({ event: { name, context } });
const local = (name, args) => ({ functionCall: { '@call': name, args } });
const options = [
  { label: 'One', value: 'a' },
  { label: 'Two', value: 'b' },
];
const components = [
  {
    id: 'root',
    component: 'Column',
    children: [
      'row',
      'line',
      'photo',
      'progress',
      'card',
      'check',
      'toggle',
      'chips',
      'list',
      'radio',
      'select',
      'segments',
      'search',
      'name',
      'dates',
      'time',
      'slider',
      'dialog',
    ],
  },
  {
    id: 'row',
    component: 'Row',
    overflow: 'stack',
    children: ['title', 'badge'],
  },
  { id: 'title', component: 'Text', text: '**Weekend stay**' },
  {
    id: 'badge',
    component: 'Badge',
    variant: 'large',
    text: '3',
    child: 'icon',
  },
  { id: 'icon', component: 'Icon', icon: 'sys-icon-heart' },
  { id: 'line', component: 'Divider' },
  {
    id: 'photo',
    component: 'Image',
    url: '/stay.jpg',
    altText: 'Room',
    size: 'medium',
  },
  { id: 'progress', component: 'ProgressIndicator', value: 42 },
  {
    id: 'card',
    component: 'Card',
    title: 'Reservation',
    children: ['buttons', 'notice'],
    action: event('card'),
  },
  { id: 'buttons', component: 'ButtonGroup', children: ['more', 'favorite'] },
  {
    id: 'more',
    component: 'Button',
    labelText: 'Add night',
    action: local('adjustValue', { path: '/count', delta: 1, max: 4 }),
  },
  {
    id: 'favorite',
    component: 'IconButton',
    icon: 'sys-icon-heart',
    tooltip: 'Favorite',
    action: local('toggleValue', { path: '/favorite' }),
  },
  {
    id: 'notice',
    component: 'Banner',
    text: 'Saved',
    actions: [{ label: 'Undo', action: event('undo') }],
  },
  {
    id: 'check',
    component: 'Checkbox',
    label: 'Confirm',
    checked: path('checked'),
    indeterminate: path('mixed'),
    action: event('check', { checked: path('checked'), mixed: path('mixed') }),
  },
  {
    id: 'toggle',
    component: 'Switch',
    label: 'Alerts',
    checked: path('alerts'),
  },
  {
    id: 'chips',
    component: 'Chips',
    variant: 'filter-multiple',
    options: [
      { label: 'Direct', selected: path('direct'), action: event('filter') },
    ],
  },
  {
    id: 'list',
    component: 'List',
    items: [
      {
        headline: 'Flight',
        selected: path('selected'),
        action: event('pick', { selected: path('selected') }),
      },
    ],
  },
  {
    id: 'radio',
    component: 'RadioButton',
    label: 'Flight',
    options,
    value: path('flight'),
  },
  {
    id: 'select',
    component: 'OptionSelector',
    label: 'Choice',
    options,
    selectedValues: path('choices'),
  },
  {
    id: 'segments',
    component: 'SegmentedButton',
    multiSelect: true,
    selectedValues: path('segments'),
    options: [
      { value: 'a', labelText: 'Small' },
      { value: 'b', labelText: 'Large' },
    ],
  },
  {
    id: 'search',
    component: 'Search',
    inputText: path('query'),
    action: event('find', { q: path('query') }),
  },
  { id: 'name', component: 'TextField', label: 'Guest', value: path('guest') },
  {
    id: 'dates',
    component: 'Datepicker',
    label: 'Dates',
    variant: 'range-picker',
    value: path('start'),
    endDate: path('end'),
  },
  {
    id: 'time',
    component: 'Timepicker',
    is24Hour: true,
    label: 'Departure',
    variant: 'input',
    value: path('time'),
  },
  {
    id: 'slider',
    component: 'Slider',
    value: path('stars'),
    min: 0,
    max: 5,
    step: 1,
    '@accessibility': { label: 'Stars' },
  },
  {
    id: 'dialog',
    component: 'Dialog',
    title: 'Details',
    open: path('show'),
    trigger: 'review',
    children: ['details'],
  },
  {
    id: 'review',
    component: 'Button',
    labelText: 'Review',
    action: local('setValue', { path: '/show', value: true }),
  },
  { id: 'details', component: 'Text', text: 'Ready' },
];
const dataModel = {
  count: 1,
  favorite: false,
  checked: false,
  mixed: true,
  alerts: false,
  direct: false,
  selected: false,
  flight: 'a',
  choices: ['a'],
  segments: ['a'],
  query: '',
  guest: '',
  start: '2026-04-12',
  end: '2026-04-15',
  time: '12:45',
  stars: 3,
  show: false,
};

/** Same catalog, pointer edits, trusted actions and keyboard sequence in both installed renderers. */
export async function foundation(page, catalogId) {
  assert.equal(new Set(components.map((c) => c.component)).size, 26);
  await page.evaluate(
    ({ catalogId, components, dataModel }) => {
      const surfaceId = 'booking';
      window.runtime.apply({ version: '1.0', deleteSurface: { surfaceId } });
      window.sent.length = 0;
      window.runtime.apply({
        version: '1.0',
        createSurface: { surfaceId, catalogId, components, dataModel },
      });
    },
    { catalogId, components, dataModel }
  );
  const node = (id) => page.locator('[data-a2ui-id="' + id + '"]');
  const button = (name) => page.getByRole('button', { name, exact: true });
  await node('title').locator('strong').waitFor();
  for (const { id } of components)
    if (id !== 'details') assert.equal(await node(id).count(), 1, id);
  assert.equal(await page.getByRole('img', { name: 'Room' }).count(), 1);
  assert.equal(
    await page.getByRole('progressbar').getAttribute('aria-valuenow'),
    '42'
  );
  for (const dir of ['rtl', 'ltr']) {
    await page.evaluate((dir) => (document.documentElement.dir = dir), dir);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      ),
      'Foundation overflow ' + dir
    );
  }
  await button('Add night').click();
  await button('Favorite').click();
  await button('Undo').click();
  await page.getByRole('checkbox', { name: 'Confirm' }).press('Space');
  await page.getByRole('switch', { name: 'Alerts' }).press('Space');
  await node('chips').getByText('Direct').click();
  await node('list').getByText('Flight').click();
  await node('radio').getByRole('radio').first().press('ArrowRight');
  await node('select').locator('select').selectOption({ label: 'Two' });
  await node('segments').getByText('Large').click();
  await node('search').locator('input').fill('Paris');
  await node('search').locator('input').press('Enter');
  await page.getByLabel('Guest', { exact: true }).fill('Ada');
  await node('dates').locator('input').first().fill('2026-04-13');
  await node('time').locator('input').first().fill('13:30');
  await page.getByRole('slider', { name: 'Stars' }).press('ArrowRight');
  await button('Review').click();
  await page.getByRole('dialog').getByText('Ready').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  const { model, sent } = await page.evaluate(() => ({
    model: window.runtime.model('booking'),
    sent: window.sent,
  }));
  assert.deepEqual(model, {
    ...dataModel,
    count: 2,
    favorite: true,
    checked: true,
    mixed: false,
    alerts: true,
    direct: true,
    selected: true,
    flight: 'b',
    choices: ['b'],
    segments: ['a', 'b'],
    query: 'Paris',
    guest: 'Ada',
    start: '2026-04-13',
    time: '13:30',
    stars: 4,
  });
  assert.deepEqual(
    sent.map(({ action }) => [action?.name, action?.context]),
    [
      ['undo', {}],
      ['check', { checked: true, mixed: false }],
      ['filter', {}],
      ['pick', { selected: true }],
      ['find', { q: 'Paris' }],
    ]
  );
  console.log('All 26 Foundation components passed');
}
