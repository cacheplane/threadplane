import { basicCatalogId, createA2uiRuntime } from '@threadplane/a2ui';

export function createBooking(initial: string, report: (value: string) => void) {
  const runtime = createA2uiRuntime({
    send(frame) {
      if ('action' in frame) {
        const { name, context } = frame.action;
        report(JSON.stringify({ name, context }, null, 2));
      }
    },
  });

  const guest = { '@path': '/guest' };
  const checks = [{
    condition: { '@call': 'required', args: { value: guest } },
    message: 'Enter a guest name.',
  }];

  runtime.apply({
    version: '1.0',
    createSurface: {
      surfaceId: 'booking',
      catalogId: basicCatalogId,
      dataModel: { guest: initial },
      components: [
        { id: 'root', component: 'Column', children: ['name', 'save'] },
        {
          id: 'name', component: 'TextField', label: 'Guest',
          value: guest, '@checks': checks,
        },
        {
          id: 'save', component: 'Button', child: 'title',
          variant: 'primary', '@checks': checks,
          action: { event: { name: 'saveGuest', context: { guest } } },
        },
        { id: 'title', component: 'Text', text: 'Save guest' },
      ],
    },
  });
  return runtime;
}
