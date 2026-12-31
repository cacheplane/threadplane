import { basicCatalogId, type Inbound } from '@threadplane/a2ui';

export const alerts: Inbound = {
  version: '1.0',
  createSurface: {
    surfaceId: 'alerts',
    catalogId: basicCatalogId,
    dataModel: { failed: true, passed: false },
    components: [
      { id: 'root', component: 'Column', children: ['fail', 'pass'] },
      {
        id: 'fail',
        component: 'CheckBox',
        label: 'Build failed',
        value: { '@path': '/failed' },
      },
      {
        id: 'pass',
        component: 'CheckBox',
        label: 'Build passed',
        value: { '@path': '/passed' },
      },
    ],
  },
};

export const includePassed: Inbound = {
  version: '1.0',
  updateDataModel: { surfaceId: 'alerts', path: '/passed', value: true },
};

export const examples: Record<
  string,
  {
    title: string;
    paths?: string[];
    steps: Record<string, Inbound>;
  }
> = {
  introduction: {
    title: 'Build notifications',
    paths: ['/failed', '/passed'],
    steps: { create: alerts, update: includePassed },
  },
  'message-protocol': {
    title: 'Worker pool',
    paths: ['/size'],
    steps: {
      create: {
        version: '1.0',
        createSurface: {
          surfaceId: 'pool',
          catalogId: basicCatalogId,
          dataModel: { size: 3 },
          components: [
            {
              id: 'root',
              component: 'Slider',
              label: 'Workers',
              min: 1,
              max: 9,
              steps: 8,
              value: { '@path': '/size' },
            },
          ],
        },
      },
      button: {
        version: '1.0',
        updateComponents: {
          surfaceId: 'pool',
          components: [
            { id: 'root', component: 'Column', children: ['count', 'apply'] },
            {
              id: 'count',
              component: 'Slider',
              label: 'Workers',
              min: 1,
              max: 9,
              steps: 8,
              value: { '@path': '/size' },
            },
            {
              id: 'apply',
              component: 'Button',
              child: 'label',
              variant: 'primary',
              action: {
                event: {
                  name: 'resize',
                  context: { size: { '@path': '/size' } },
                },
              },
            },
            { id: 'label', component: 'Text', text: 'Apply' },
          ],
        },
      },
      update: {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'pool',
          path: '/size',
          value: 6,
        },
      },
    },
  },
  'data-model': {
    title: 'Reviewers',
    paths: ['/people/0/name', '/people/1/name'],
    steps: {
      list: {
        version: '1.0',
        createSurface: {
          surfaceId: 'review',
          catalogId: basicCatalogId,
          dataModel: {
            people: [{ name: 'Ada' }, { name: 'Grace' }],
          },
          components: [
            {
              id: 'root',
              component: 'Column',
              children: {
                path: '/people',
                componentId: 'person',
              },
            },
            {
              id: 'person',
              component: 'TextField',
              label: 'Reviewer',
              value: { '@path': 'name' },
            },
          ],
        },
      },
      'edit-one': {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'review',
          path: '/people/1/name',
          value: 'Lin',
        },
      },
      'replace-all': {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'review',
          path: '/people',
          value: [{ name: 'Kai' }, { name: 'Sam' }],
        },
      },
    },
  },
  'adapters-and-validation': {
    title: 'Pickup date',
    paths: ['/day'],
    steps: {
      'out-of-range': {
        version: '1.0',
        createSurface: {
          surfaceId: 'pickup',
          catalogId: basicCatalogId,
          dataModel: { day: '2027-01-11' },
          components: [
            { id: 'root', component: 'Column', children: ['date', 'save'] },
            {
              id: 'date',
              component: 'DateTimeInput',
              label: 'January 2–10, 2027',
              enableDate: true,
              min: '2027-01-02',
              max: '2027-01-10',
              value: { '@path': '/day' },
            },
            {
              id: 'save',
              component: 'Button',
              child: 'label',
              variant: 'primary',
              '@checks': [
                {
                  condition: {
                    '@call': 'required',
                    args: { value: { '@path': '/day' } },
                  },
                  message: 'Choose a pickup date.',
                },
              ],
              action: {
                event: {
                  name: 'reserve',
                  context: { day: { '@path': '/day' } },
                },
              },
            },
            { id: 'label', component: 'Text', text: 'Reserve' },
          ],
        },
      },
      'last-day': {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'pickup',
          path: '/day',
          value: '2027-01-10',
        },
      },
    },
  },
  schema: {
    title: 'Email preferences',
    paths: ['/weekly'],
    steps: {
      literal: {
        version: '1.0',
        createSurface: {
          surfaceId: 'email',
          catalogId: basicCatalogId,
          dataModel: { weekly: false },
          components: [
            { id: 'root', component: 'Column', children: ['digest', 'save'] },
            {
              id: 'digest',
              component: 'CheckBox',
              label: 'Weekly digest',
              value: { '@path': '/weekly' },
            },
            {
              id: 'save',
              component: 'Button',
              child: 'label',
              variant: 'primary',
              action: {
                event: {
                  name: 'subscribe',
                  context: { weekly: false },
                },
              },
            },
            { id: 'label', component: 'Text', text: 'Save' },
          ],
        },
      },
      binding: {
        version: '1.0',
        updateComponents: {
          surfaceId: 'email',
          components: [
            {
              id: 'save',
              component: 'Button',
              child: 'label',
              variant: 'primary',
              action: {
                event: {
                  name: 'subscribe',
                  context: { weekly: { '@path': '/weekly' } },
                },
              },
            },
          ],
        },
      },
    },
  },
  'parser-resolver-guards': {
    title: 'Message inspector',
    steps: {
      'missing-child': {
        version: '1.0',
        createSurface: {
          surfaceId: 'invoice',
          catalogId: basicCatalogId,
          components: [
            { id: 'root', component: 'Column', children: ['title', 'total'] },
            { id: 'title', component: 'Text', text: 'Invoice #872' },
          ],
        },
      },
      complete: {
        version: '1.0',
        updateComponents: {
          surfaceId: 'invoice',
          components: [{ id: 'total', component: 'Text', text: '$148.00 due' }],
        },
      },
    },
  },
};
