export const deployment = {
  root: 'release',
  elements: {
    release: {
      type: 'Panel',
      props: { title: 'Deploy #482' },
      children: ['status', 'commit'],
    },
    status: { type: 'Line', props: { text: 'Production · Live' } },
    commit: {
      type: 'Line',
      props: { text: 'a8f21c · Fix sign-in redirect' },
      visible: { $state: '/showDetail' },
    },
  },
};

export const usage = {
  root: 'minutes',
  elements: {
    minutes: {
      type: 'Metric',
      props: {
        label: 'Build minutes',
        value: {
          $computed: 'multiply',
          args: { a: { $state: '/builds' }, b: 6 },
        },
      },
    },
  },
};

export const profile = {
  root: 'profile',
  elements: {
    profile: {
      type: 'Panel',
      props: { title: 'Profile' },
      children: ['field', 'preview'],
    },
    field: { type: 'Field', props: { name: { $bindState: '/user/name' } } },
    preview: { type: 'Line', props: { text: { $state: '/user/name' } } },
  },
};

export const latency = {
  root: 'latency',
  elements: {
    latency: {
      type: 'Metric',
      props: { label: 'p95 latency', value: '184 ms' },
    },
  },
};

export const reviews = [
  { name: 'Keyboard shortcuts', number: 184 },
  { name: 'Search filters', number: 185 },
  { name: 'Export history', number: 186 },
];

export function queue(framework: 'angular' | 'react') {
  const repeat = { statePath: '/reviews' };
  return {
    root: 'queue',
    elements: {
      queue: {
        type: 'Panel',
        props: { title: 'Review queue' },
        children: ['row'],
        ...(framework === 'react' && { repeat }),
      },
      row: {
        type: 'Review',
        props: { name: { $item: 'name' }, number: { $item: 'number' } },
        ...(framework === 'angular' && { repeat }),
      },
    },
  };
}

export function draft(action: 'save' | 'publish') {
  const label = action === 'save' ? 'Save draft' : 'Publish';
  return {
    root: 'draft',
    elements: {
      draft: {
        type: 'Draft',
        props: { title: 'Release notes', label },
        on: { press: { action, params: { id: 'note-42' } } },
      },
    },
  };
}

export const functions = {
  multiply: ({ a, b }: Record<string, unknown>) =>
    typeof a === 'number' && typeof b === 'number' ? a * b : 'Waiting',
};

export function handlers(report: (message: string) => void) {
  return {
    save: ({ id }: Record<string, unknown>) => report('save · ' + String(id)),
    publish: ({ id }: Record<string, unknown>) =>
      report('publish · ' + String(id)),
  };
}
