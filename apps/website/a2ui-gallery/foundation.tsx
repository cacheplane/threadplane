import { foundationCatalogId } from '@threadplane/a2ui/foundation';
import {
  experimentalFoundation as angular,
  FOUNDATION_ICONS,
} from '@threadplane/angular/a2ui/foundation';
import {
  experimentalFoundation as react,
  FoundationIcons,
} from '@threadplane/react/a2ui/foundation';
import { A2uiSurface } from '@threadplane/react/a2ui';
import type { Model } from '@threadplane/a2ui';
import {
  exampleFactory,
  component,
  text,
  path,
  row,
  layouts,
  content,
  action,
  accessible,
  image,
  alt,
  options,
} from './examples';
import type { Catalog } from './renderers';
const icons = {
  'custom:search':
    'M10 2a8 8 0 1 0 4.9 14.3l5.7 5.7 1.4-1.4-5.7-5.7A8 8 0 0 0 10 2m0 2a6 6 0 1 1 0 12 6 6 0 0 1 0-12',
  'custom:heart': 'M12 21 3 12C-3 5 6-1 12 6 18-1 27 5 21 12Z',
  'custom:plane':
    'M11 3a1.5 1.5 0 0 1 3 0v6l8 6v2l-8-3v5l3 2v1l-4.5-1-4.5 1v-1l3-2v-5l-8 3v-2l8-6z',
  'custom:star':
    'm12 1 3.2 7 7.5.8-5.5 5.3 1.5 7.7-6.7-3.8-6.7 3.8 1.5-7.7L1.3 8.8 8.8 8z',
  'custom:bell':
    'M2 18v-1l3-3V9q0-6 6-7V1h2v1q6 1 6 7v5l3 3v1zM9 20a3 3 0 0 0 6 0z',
  'custom:pin':
    'M12 23S4 14 4 9a8 8 0 1 1 16 0c0 5-8 14-8 14M9 9a3 3 0 1 0 6 0 3 3 0 0 0-6 0',
};
const paths = {
  ...icons,
  'sys-icon-check': 'M3 12l1.5-1.5 5 5 10-10L21 7 9.5 18.5z',
  'sys-icon-close': 'M4 5l1-1 7 7 7-7 1 1-7 7 7 7-1 1-7-7-7 7-1-1 7-7z',
};
const glyphs = Object.fromEntries(
  Object.entries(paths).map(([name, d]) => [
    name,
    <svg
      key={name}
      width="1em"
      height="1em"
      viewBox="0 0 24 24"
      fill="currentColor"
    >
      <path d={d} />
    </svg>,
  ])
);
const add = exampleFactory(foundationCatalogId);
const call = (name: string, args: Model) => ({
  functionCall: { '@call': name, args },
});
const button = (id: string, labelText: string, variant = 'filled') =>
  component(id, 'Button', { labelText, variant, action: action(id) });
const foundationImage = (id: string) =>
  component(id, 'Image', {
    ...image,
    altText: alt,
    containerShape: 'sys-shape-small',
  });
const examples = [
  add('Card', 'Featured', [
    component('root', 'Card', { children: ['city', 'hotel', 'time'] }),
    foundationImage('city'),
    text('hotel', '**Lisbon, Portugal**'),
    text('time', 'May 14 – 17  ·  2 guests  ·  3 nights'),
  ]),
  add('Button', 'Featured', [
    row(['reserve', 'details', 'cancel'], { overflow: 'wrap' }),
    button('reserve', 'Reserve'),
    button('details', 'Details', 'outlined'),
    button('cancel', 'Cancel', 'text'),
  ]),
  add(
    'TextField',
    'Featured',
    {
      label: 'Guest name',
      value: path('guest'),
      placeholder: 'Full name',
      variant: 'outlined',
      helperText: 'Use the name on your passport.',
    },
    { guest: 'Alex Morgan' }
  ),
  add(
    'Slider',
    'Featured',
    {
      value: path('budget'),
      min: 50,
      max: 500,
      variant: 'range',
      endValue: path('upper'),
      step: 10,
      ...accessible('Nightly budget (€)'),
    },
    { budget: 120, upper: 310 }
  ),
  add(
    'Switch',
    'Inputs',
    { checked: path('on'), label: 'Price alerts' },
    { on: true }
  ),
  add(
    'Checkbox',
    'Inputs',
    { checked: path('breakfast'), label: 'Include breakfast' },
    { breakfast: true }
  ),
  add(
    'Chips',
    'Inputs',
    {
      variant: 'filter-multiple',
      options: ['Pool', 'Wi-Fi', 'Parking'].map((label, i) => ({
        label,
        selected: path('filter' + i),
        action: action('filter'),
      })),
    },
    { filter0: true, filter1: true, filter2: false }
  ),
  add(
    'SegmentedButton',
    'Inputs',
    {
      options: options.map(({ label, value }) => ({ labelText: label, value })),
      selectedValues: path('room'),
    },
    { room: ['deluxe'] }
  ),
  add(
    'RadioButton',
    'Inputs',
    { label: 'Room type', options, value: path('room') },
    { room: 'suite' }
  ),
  add(
    'OptionSelector',
    'Inputs',
    { label: 'Room type', options, selectedValues: path('room') },
    { room: ['deluxe'] }
  ),
  add(
    'Search',
    'Inputs',
    {
      trailingIcon: 'custom:search',
      inputText: path('city'),
      supportingText: 'Search destinations',
      action: { event: { name: 'search', context: { query: path('city') } } },
    },
    { city: 'Lisbon' }
  ),
  add(
    'Datepicker',
    'Inputs',
    {
      label: 'Stay dates',
      variant: 'range-picker',
      value: path('start'),
      endDate: path('end'),
    },
    { start: '2027-05-14', end: '2027-05-17' }
  ),
  add(
    'Timepicker',
    'Inputs',
    {
      label: 'Check-in',
      variant: 'input',
      value: path('time'),
      is24Hour: true,
    },
    { time: '15:30' }
  ),
  add('ButtonGroup', 'Inputs', [
    component('root', 'ButtonGroup', {
      variant: 'connected',
      children: ['map', 'photos', 'reviews'],
    }),
    button('map', 'Map', 'tonal'),
    button('photos', 'Photos', 'tonal'),
    button('reviews', 'Reviews', 'tonal'),
  ]),
  add(
    'IconButton',
    'Inputs',
    {
      icon: 'custom:heart',
      tooltip: 'Favorite',
      variant: 'tonal',
      selected: path('liked'),
      action: call('toggleValue', { path: '/liked' }),
    },
    { liked: false }
  ),
  add(
    'Dialog',
    'Layout',
    [
      component('root', 'Dialog', {
        open: path('open'),
        title: 'Your reservation',
        trigger: 'open',
        children: ['stay'],
      }),
      component('open', 'Button', {
        labelText: 'Review stay',
        action: call('setValue', { path: '/open', value: true }),
      }),
      text('stay', '**Lisbon, Portugal** · 3 nights for €540'),
    ],
    { open: false }
  ),
  add(
    'List',
    'Layout',
    {
      items: ['Alfama', 'Chiado', 'Belém'].map((headline, i) => ({
        headline,
        selected: path('area' + i),
        action: action('select'),
      })),
    },
    { area0: false, area1: true, area2: false }
  ),
  ...layouts(add),
  add('Banner', 'Content', {
    title: 'Fare update',
    text: 'Your flight is now €35 less.',
    actions: [{ label: 'View flight', action: action('flight') }],
    closeButton: true,
  }),
  add('Badge', 'Content', [
    component('root', 'Badge', { text: '3', variant: 'large', child: 'bell' }),
    component('bell', 'Icon', {
      icon: 'custom:bell',
      ...accessible('Notifications'),
    }),
  ]),
  add('ProgressIndicator', 'Content', {
    variant: 'linear',
    value: 65,
    ...accessible('Booking progress'),
  }),
  content(add),
  add('Icon', 'Content', [
    row(['plane', 'pin', 'star', 'heart']),
    ...['plane', 'pin', 'star', 'heart'].map((name) =>
      component(name, 'Icon', { icon: 'custom:' + name, ...accessible(name) })
    ),
  ]),
  add('Image', 'Content', [foundationImage('root')]),
];
const extension = react();
export const foundation: Catalog = {
  name: 'Foundation',
  examples,
  angular: angular(),
  providers: [{ provide: FOUNDATION_ICONS, useValue: icons }],
  react: extension,
  View: (props) => (
    <FoundationIcons.Provider value={glyphs}>
      <A2uiSurface {...props} />
    </FoundationIcons.Provider>
  ),
};
