import type { DemoSpec } from '../../../../spec-rendering/angular/src/app/specs';

export const REPEAT_LOOPS_SPECS: DemoSpec[] = [
  {
    label: 'Simple List',
    json: JSON.stringify({
      root: 'root',
      elements: {
        root: {
          type: 'Heading',
          props: { content: 'Simple List' },
          children: ['row'],
        },
        // One element declaration, one rendered row per entry in /items.
        // `{ $item: 'label' }` reads the `label` field of the current item;
        // `{ $item: '' }` would resolve to the whole item instead.
        row: {
          type: 'Text',
          repeat: { statePath: '/items' },
          props: { content: { $item: 'label' } },
        },
      },
    }, null, 2),
  },
  {
    label: 'Task List',
    json: JSON.stringify({
      root: 'root',
      elements: {
        root: {
          type: 'Card',
          props: { title: 'Task List' },
          children: ['task1', 'task2', 'task3'],
        },
        task1: {
          type: 'Text',
          props: { content: 'Review pull request' },
        },
        task2: {
          type: 'Text',
          props: { content: 'Update documentation' },
        },
        task3: {
          type: 'Text',
          props: { content: 'Deploy to staging' },
        },
      },
    }, null, 2),
  },
  {
    label: 'Sections',
    json: JSON.stringify({
      root: 'root',
      elements: {
        root: {
          type: 'Heading',
          props: { content: 'Multiple Sections' },
          children: ['section'],
        },
        section: {
          type: 'Card',
          repeat: { statePath: '/sections' },
          props: { title: { $item: 'title' } },
          children: ['task'],
        },
        task: {
          type: 'Text',
          repeat: { statePath: { $item: 'tasks' } },
          props: { content: { $item: '' } },
        },
      },
    }, null, 2),
  },
];
