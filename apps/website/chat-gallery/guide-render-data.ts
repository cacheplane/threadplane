import type { RenderSpecData as Spec } from '@threadplane/react/render';

export interface Selection {
  framework: 'angular' | 'react';
  guide: string;
  variant: string;
}

const garden = { name: 'Portland Japanese Garden', time: '9:00 AM' };
const books = 'Powell’s Books';
const stops = [
  garden,
  { name: books, time: '12:00 PM' },
  { name: 'Lan Su Chinese Garden', time: '3:00 PM' },
];
const morning = { type: 'Stop', props: garden };
const day = { type: 'Day', props: { title: 'Saturday in Portland' } };

export function tripSpec({
  framework,
  guide,
  variant,
}: Selection): Spec | null {
  switch (guide) {
    case 'installation':
      return {
        root: 'trip',
        elements: {
          trip: {
            type: 'Heading',
            props: { title: variant === 'portland' ? 'Portland' : 'Seattle' },
          },
        },
      };
    case 'lifecycle':
      return variant === 'hide'
        ? null
        : { root: 'morning', elements: { morning } };
    case 'events': {
      const label = variant === 'save' ? 'Save stop' : 'Remove stop';
      return {
        root: 'morning',
        elements: {
          morning: {
            type: 'Stop',
            props: { ...garden, label },
            on: { press: { action: variant, params: { name: garden.name } } },
          },
        },
      };
    }
    case 'state-store':
      return {
        root: 'morning',
        elements: {
          morning: {
            type: 'Stop',
            props: { ...garden, name: { $state: '/name' } },
          },
        },
      };
    case 'computed-functions':
      return {
        root: 'tickets',
        elements: {
          tickets: {
            type: 'Tickets',
            props: {
              total: {
                $computed: 'total',
                args: { price: 12, guests: { $state: '/guests' } },
              },
            },
          },
        },
      };
    case 'repeat-loops': {
      const repeat = { statePath: '/stops' };
      return {
        root: 'trip',
        state: { stops: stops.slice(0, variant === 'two' ? 2 : 3) },
        elements: {
          trip: {
            ...day,
            children: ['stop'],
            ...(framework === 'react' && { repeat }),
          },
          stop: {
            type: 'Stop',
            props: { name: { $item: 'name' }, time: { $item: 'time' } },
            ...(framework === 'angular' && { repeat }),
          },
        },
      };
    }
    case 'quickstart':
    case 'element-rendering':
    case 'specs': {
      const single = variant === 'morning' || variant === 'one';
      return {
        root: 'trip',
        elements: {
          trip: {
            ...day,
            children: single ? ['morning'] : ['morning', 'noon'],
          },
          morning,
          ...(variant !== 'first' &&
            variant !== 'one' && { noon: { type: 'Stop', props: stops[1] } }),
        },
      };
    }
    default:
      return {
        root: 'morning',
        elements: {
          morning:
            variant === 'books'
              ? { type: 'Stop', props: { ...garden, name: books } }
              : morning,
        },
      };
  }
}

export function tripState(variant: string) {
  return {
    name: variant === 'books' ? books : garden.name,
    guests: variant === 'three' ? 3 : 1,
  };
}

export const functions = {
  total: (args: Record<string, unknown>) =>
    '$' + Number(args['price']) * Number(args['guests']),
};

export interface ViewProps {
  spec: Spec | null;
  variant: string;
  report: (value: string) => void;
}

export function tripHandlers(report: ViewProps['report']) {
  return {
    save: (p: Record<string, unknown>) => report('save · ' + String(p['name'])),
    remove: (p: Record<string, unknown>) =>
      report('remove · ' + String(p['name'])),
  };
}
