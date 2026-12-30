import { basicCatalogId, type A2uiActionMessage } from '@threadplane/a2ui';
import type { FakeAgentSessionInit } from '@threadplane/core/testing';

export type InspectAction = (frame: A2uiActionMessage) => void;

const nonstop = { '@path': '/nonstop' };
const frame = {
  version: '1.0',
  createSurface: {
    surfaceId: 'flights',
    catalogId: basicCatalogId,
    dataModel: { nonstop: true },
    components: [
      { id: 'root', component: 'Card', child: 'filters' },
      {
        id: 'filters',
        component: 'Column',
        children: ['route', 'stops', 'search'],
      },
      { id: 'route', component: 'Text', text: 'SFO → PDX' },
      {
        id: 'stops',
        component: 'CheckBox',
        label: 'Nonstop only',
        value: nonstop,
      },
      {
        id: 'search',
        component: 'Button',
        child: 'label',
        variant: 'primary',
        action: {
          event: {
            name: 'searchFlights',
            context: { from: 'SFO', to: 'PDX', nonstop },
          },
        },
      },
      { id: 'label', component: 'Text', text: 'Search flights' },
    ],
  },
};

export const flightReply = '---a2ui_JSON---\n' + JSON.stringify(frame);
export const flightSession: FakeAgentSessionInit = {
  messages: [
    { role: 'user', content: 'Find flights to Portland.' },
    { role: 'assistant', content: flightReply },
  ],
  onSubmit(_, fake) {
    fake.stream({ text: flightReply }).complete();
  },
};
