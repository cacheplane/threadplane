import type { UIElement } from '@json-render/core';
import type { RenderElementData, RenderValue } from '@threadplane/react/render';
import {
  PanelTop,
  ChartColumn,
  ListChecks,
  MousePointerClick,
  TextCursorInput,
  ChevronDown,
  SquareCheck,
  ListPlus,
  SlidersHorizontal,
  TrendingUp,
  Tag,
  ChartNoAxesGantt,
  Heading,
  Type,
  Rows2,
  Minus,
  LoaderCircle,
} from 'lucide-react';

export const symbols = {
  Card: PanelTop,
  BarChart: ChartColumn,
  Task: ListChecks,
  Button: MousePointerClick,
  TextField: TextCursorInput,
  Select: ChevronDown,
  Checkbox: SquareCheck,
  Stepper: ListPlus,
  Slider: SlidersHorizontal,
  StatCard: TrendingUp,
  Badge: Tag,
  Progress: ChartNoAxesGantt,
  Heading,
  Text: Type,
  Stack: Rows2,
  Divider: Minus,
  PendingFallback: LoaderCircle,
};
export type Name = keyof typeof symbols;
type Props = Record<string, RenderValue>;
type Element = UIElement<Name, Props> & RenderElementData;
export interface Example {
  name: Name;
  group: 'Featured' | 'Inputs' | 'Data' | 'Content & layout';
  spec: { root: string; elements: Record<string, Element>; state?: Props };
}

const bind = (key: string) => ({ $bindState: '/' + key });
const read = (key: string) => ({ $state: '/' + key });
const stepper = { label: 'Nights', value: bind('nights'), min: 1, max: 7 };
const total = {
  $computed: 'totalPrice',
  args: { nights: read('nights'), rate: 180 },
};
export const functions = {
  totalPrice: ({ nights, rate }: Record<string, unknown>) =>
    '€' + Number(nights) * Number(rate),
  greeting: ({ name }: Record<string, unknown>) =>
    name ? 'Welcome, ' + name + '!' : 'Welcome!',
};

function single(
  name: Name,
  group: Example['group'],
  props: Props,
  state?: Props
): Example {
  return {
    name,
    group,
    spec: { root: 'view', elements: { view: { type: name, props } }, state },
  };
}

const examples: Example[] = [
  {
    name: 'Card',
    group: 'Featured',
    spec: {
      root: 'stay',
      elements: {
        stay: {
          type: 'Card',
          props: {
            title: 'Alfama guesthouse',
            subtitle: 'Lisbon, Portugal · €180 per night',
          },
          children: ['nights', 'rule', 'price'],
        },
        nights: { type: 'Stepper', props: stepper },
        rule: { type: 'Divider', props: {} },
        price: {
          type: 'StatCard',
          props: { label: 'Stay total', value: total },
        },
      },
      state: { nights: 3 },
    },
  },
  single(
    'BarChart',
    'Featured',
    {
      label: 'Daily spending',
      value: bind('day'),
      points: [
        { label: 'Mon', amount: 65 },
        { label: 'Tue', amount: 90 },
        { label: 'Wed', amount: 48 },
        { label: 'Thu', amount: 124 },
        { label: 'Fri', amount: 76 },
        { label: 'Sat', amount: 104 },
        { label: 'Sun', amount: 58 },
      ],
    },
    { day: 3 }
  ),
  {
    name: 'Task',
    group: 'Featured',
    spec: {
      root: 'packing',
      elements: {
        packing: { type: 'Stack', props: {}, children: ['title', 'rows'] },
        title: { type: 'Heading', props: { text: 'Before departure' } },
        // Angular repeats the stack, React repeats its children. In both
        // cases the task receives the current item and its binding path.
        rows: {
          type: 'Stack',
          props: {},
          repeat: { statePath: '/tasks', key: 'title' },
          children: ['item'],
        },
        item: {
          type: 'Task',
          props: { label: { $item: 'title' }, value: { $bindItem: 'done' } },
        },
      },
      state: {
        tasks: [
          { title: 'Reserve train tickets', done: true },
          { title: 'Check in online', done: false },
          { title: 'Download the city map', done: false },
        ],
      },
    },
  },
  {
    name: 'Button',
    group: 'Featured',
    spec: {
      root: 'save',
      elements: {
        save: {
          type: 'Button',
          props: { label: read('label'), disabled: read('saved') },
          on: {
            press: {
              action: 'saveTrip',
              params: { city: read('city') },
              onSuccess: { set: { '/label': 'Trip saved', '/saved': true } },
            },
          },
        },
      },
      state: { label: 'Save trip', city: 'Lisbon', saved: false },
    },
  },
  {
    name: 'TextField',
    group: 'Inputs',
    spec: {
      root: 'guest',
      elements: {
        guest: { type: 'Stack', props: {}, children: ['input', 'preview'] },
        input: {
          type: 'TextField',
          props: { label: 'Guest name', value: bind('name') },
        },
        preview: {
          type: 'Text',
          props: {
            text: { $computed: 'greeting', args: { name: read('name') } },
          },
        },
      },
      state: { name: 'Alex' },
    },
  },
  single(
    'Select',
    'Inputs',
    {
      label: 'Room type',
      options: ['Standard', 'Deluxe', 'Suite'],
      value: bind('room'),
    },
    { room: 'Deluxe' }
  ),
  {
    name: 'Checkbox',
    group: 'Inputs',
    spec: {
      root: 'meal',
      elements: {
        meal: { type: 'Stack', props: {}, children: ['option', 'hours'] },
        option: {
          type: 'Checkbox',
          props: { label: 'Include breakfast', value: bind('included') },
        },
        hours: {
          type: 'Text',
          props: { text: 'Served in the courtyard from 7 to 10 am.' },
          visible: { $state: '/included', eq: true },
        },
      },
      state: { included: true },
    },
  },
  single(
    'Stepper',
    'Inputs',
    { ...stepper, label: 'Travelers', value: bind('travelers') },
    { travelers: 2 }
  ),
  single(
    'Slider',
    'Inputs',
    { label: 'Nightly budget', value: bind('budget'), min: 50, max: 500 },
    { budget: 180 }
  ),
  single('StatCard', 'Data', { label: 'Trip budget', value: '€1,240' }),
  single('Badge', 'Data', { text: 'Confirmed' }),
  single(
    'Progress',
    'Data',
    { label: 'Travel fund', value: read('funded') },
    { funded: 72 }
  ),
  single('Heading', 'Content & layout', { text: 'A weekend in Lisbon' }),
  // Use a real unresolved binding to exercise the renderer's default placeholder.
  {
    name: 'PendingFallback',
    group: 'Content & layout',
    spec: {
      root: 'quote',
      elements: {
        quote: { type: 'Stack', props: {}, children: ['price', 'load'] },
        price: { type: 'StatCard', props: { label: 'Fare', value: read('fare') } },
        load: {
          type: 'Button',
          props: { label: 'Load fare' },
          visible: { $state: '/loaded', eq: false },
          on: {
            press: {
              action: 'loadFare',
              onSuccess: { set: { '/fare': '€32', '/loaded': true } },
            },
          },
        },
      },
      state: { loaded: false },
    },
  },
  single('Text', 'Content & layout', {
    text: 'Take tram 28 through Alfama and walk down to the river.',
  }),
  {
    name: 'Stack',
    group: 'Content & layout',
    spec: {
      root: 'route',
      elements: {
        route: { type: 'Stack', props: {}, children: ['tag', 'train', 'time'] },
        tag: { type: 'Badge', props: { text: 'Direct train' } },
        train: { type: 'Heading', props: { text: 'Lisbon → Porto' } },
        time: { type: 'Text', props: { text: '09:30 departure · 2 h 50 min' } },
      },
    },
  },
  {
    name: 'Divider',
    group: 'Content & layout',
    spec: {
      root: 'summary',
      elements: {
        summary: {
          type: 'Stack',
          props: {},
          children: ['stay', 'line', 'cost'],
        },
        stay: { type: 'Text', props: { text: '3 nights at €180 per night' } },
        line: { type: 'Divider', props: {} },
        cost: { type: 'Text', props: { text: 'Total €540' } },
      },
    },
  },
];

export const catalog = { name: 'json-render', examples, providers: [] };
export type Point = { label: string; amount: number };
export function heights(points: readonly Point[]) {
  const max = Math.max(1, ...points.map((p) => p.amount));
  return points.map((p) => (100 * p.amount) / max);
}
