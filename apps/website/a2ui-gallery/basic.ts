import { basicCatalogId } from '@threadplane/a2ui';
import {
  exampleFactory,
  component,
  text,
  path,
  row,
  column,
  layouts,
  content,
  action,
  accessible,
  image,
  alt,
  options,
} from './examples';
const add = exampleFactory(basicCatalogId);
// The catalog accepts a single URL. Use the VP9 recording on browsers
// without a decoder for the demo's H.264 High Profile video.
const demoVideo = document
  .createElement('video')
  .canPlayType('video/mp4; codecs="avc1.64001E"')
  ? '/media/docs/ui-angular.mp4'
  : '/media/docs/ui-angular.webm';
const button = (id: string, label: string, variant = 'primary') => [
  component(id, 'Button', { child: id + 'Text', variant, action: action(id) }),
  text(id + 'Text', label),
];
const baseImage = (id: string) =>
  component(id, 'Image', {
    ...image,
    description: alt,
    variant: 'header',
    fit: 'cover',
  });
export const basicExamples = [
  add('Card', 'Featured', [
    component('root', 'Card', { child: 'trip' }),
    column(['city', 'summary'], 'trip'),
    baseImage('city'),
    component('summary', 'Row', {
      children: ['hotel', 'price'],
      justify: 'spaceBetween',
      align: 'center',
    }),
    text('hotel', '**Lisbon, Portugal**'),
    text('price', '€180 / night'),
  ]),
  add('Button', 'Featured', [
    row(['reserve', 'details', 'cancel']),
    ...button('reserve', 'Reserve'),
    ...button('details', 'Details', 'default'),
    ...button('cancel', 'Cancel', 'borderless'),
  ]),
  add(
    'TextField',
    'Featured',
    { label: 'Guest name', value: path('guest'), placeholder: 'Full name' },
    { guest: 'Alex Morgan' }
  ),
  add(
    'Slider',
    'Featured',
    {
      value: path('budget'),
      min: 50,
      max: 500,
      label: 'Nightly budget (€)',
      steps: 45,
    },
    { budget: 180 }
  ),
  add(
    'CheckBox',
    'Inputs',
    { value: path('breakfast'), label: 'Include breakfast' },
    { breakfast: true }
  ),
  add(
    'ChoicePicker',
    'Inputs',
    {
      options,
      value: path('room'),
      variant: 'mutuallyExclusive',
      displayStyle: 'chips',
      label: 'Room type',
    },
    { room: ['deluxe'] }
  ),
  add(
    'DateTimeInput',
    'Inputs',
    {
      label: 'Check-in',
      value: path('start'),
      enableDate: true,
      enableTime: true,
    },
    { start: '2027-05-14T15:30' }
  ),
  add('Tabs', 'Layout', [
    component('root', 'Tabs', {
      tabs: [
        { title: 'Stay', child: 'stay' },
        { title: 'Dining', child: 'food' },
        { title: 'Travel', child: 'ride' },
      ],
    }),
    text('stay', '**River view suite** · 2 guests'),
    text('food', 'Breakfast is served from 7 to 10 am.'),
    text('ride', 'Take tram 28 to the old town.'),
  ]),
  add('Modal', 'Layout', [
    component('root', 'Modal', { trigger: 'review', content: 'details' }),
    ...button('review', 'Review stay'),
    text('details', '**Lisbon, Portugal** · 3 nights for €540'),
  ]),
  add('List', 'Layout', [
    component('root', 'List', { children: ['first', 'second', 'third'] }),
    text('first', '**Day 1**  ·  Explore Alfama'),
    text('second', '**Day 2**  ·  Visit Belém'),
    text('third', '**Day 3**  ·  Ride tram 28'),
  ]),
  ...layouts(add),
  content(add),
  add('Icon', 'Content', [
    row(['flight', 'pin', 'star', 'heart']),
    ...['plane', 'pin', 'star', 'heart'].map((name, i) =>
      component(['flight', 'pin', 'star', 'heart'][i], 'Icon', {
        name: {
          svgPath: [
            'M400-80v-320L80-200v-100l320-260v-240q0-80 80-80t80 80v240l320 260v100L560-400v320l100 50v30L480-25 300 0v-30Z',
            'M480-40Q160-344 160-580a320 320 0 1 1 640 0Q800-344 480-40M380-580a100 100 0 1 0 200 0 100 100 0 0 0-200 0',
            'M480-920l125 270 300 40-222 210 62 310-265-145-265 145 62-310L55-610l300-40Z',
            'M480-90 110-470C-90-730 240-960 480-690 720-960 1050-730 850-470Z',
          ][i],
        },
      })
    ),
  ]),
  add('Image', 'Content', [baseImage('root')]),
  add('AudioPlayer', 'Content', {
    url: '/media/docs/chime.mp3',
    description: 'Boarding chime',
  }),
  add('Video', 'Content', {
    url: demoVideo,
    posterUrl: '/media/docs/ui-angular-poster.png',
    ...accessible('Threadplane demo'),
  }),
];
