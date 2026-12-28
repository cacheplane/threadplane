// Flight surfaces from cockpit/ag-ui/a2ui/angular/e2e/fixtures/a2ui.json.
import type { Inbound } from '@threadplane/a2ui';
import type { Example } from './examples';
export const flights: Example['frame'][] = [
  {
    version: '1.0',
    createSurface: {
      surfaceId: 'booking',
      catalogId:
        'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
      components: [
        { id: 'root', component: 'Column', children: ['card'] },
        { id: 'card', component: 'Card', child: 'card_col' },
        {
          id: 'card_col',
          component: 'Column',
          children: [
            'title',
            'origin',
            'dest',
            'date',
            'passengers',
            'fare',
            'submit',
          ],
        },
        { id: 'title', component: 'Text', text: '## Book a flight' },
        {
          id: 'origin',
          component: 'ChoicePicker',
          label: 'Origin',
          options: [
            { label: 'LAX', value: 'LAX' },
            { label: 'JFK', value: 'JFK' },
            { label: 'SFO', value: 'SFO' },
            { label: 'ORD', value: 'ORD' },
            { label: 'BOS', value: 'BOS' },
            { label: 'ATL', value: 'ATL' },
            { label: 'DFW', value: 'DFW' },
            { label: 'SEA', value: 'SEA' },
            { label: 'MIA', value: 'MIA' },
            { label: 'DEN', value: 'DEN' },
          ],
          value: { '@path': '/origin' },
          variant: 'mutuallyExclusive',
        },
        {
          id: 'dest',
          component: 'ChoicePicker',
          label: 'Destination',
          options: [
            { label: 'LAX', value: 'LAX' },
            { label: 'JFK', value: 'JFK' },
            { label: 'SFO', value: 'SFO' },
            { label: 'ORD', value: 'ORD' },
            { label: 'BOS', value: 'BOS' },
            { label: 'ATL', value: 'ATL' },
            { label: 'DFW', value: 'DFW' },
            { label: 'SEA', value: 'SEA' },
            { label: 'MIA', value: 'MIA' },
            { label: 'DEN', value: 'DEN' },
          ],
          value: { '@path': '/dest' },
          variant: 'mutuallyExclusive',
        },
        {
          id: 'date',
          component: 'DateTimeInput',
          label: 'Departure date (YYYY-MM-DD)',
          value: { '@path': '/date' },
          enableDate: true,
        },
        {
          id: 'passengers',
          component: 'TextField',
          label: 'Passengers',
          value: { '@path': '/passengers' },
          variant: 'number',
        },
        {
          id: 'fare',
          component: 'ChoicePicker',
          label: 'Fare class',
          options: [
            { label: 'Economy', value: 'Economy' },
            { label: 'Premium', value: 'Premium' },
            { label: 'Business', value: 'Business' },
            { label: 'First', value: 'First' },
          ],
          value: { '@path': '/fare_class' },
          variant: 'mutuallyExclusive',
        },
        {
          id: 'submit',
          component: 'Button',
          child: 'submit_label',
          variant: 'primary',
          action: {
            event: {
              name: 'bookingSubmit',
              context: {
                formId: 'booking',
                origin: { '@path': '/origin' },
                dest: { '@path': '/dest' },
                date: { '@path': '/date' },
                passengers: { '@path': '/passengers' },
                fare_class: { '@path': '/fare_class' },
              },
            },
          },
        },
        { id: 'submit_label', component: 'Text', text: 'Search flights' },
      ],
      dataModel: {
        origin: ['SFO'],
        dest: ['SEA'],
        date: '',
        passengers: 1,
        fare_class: ['Economy'],
      },
    },
  },
  {
    version: '1.0',
    createSurface: {
      surfaceId: 'results',
      catalogId:
        'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
      components: [
        { id: 'root', component: 'Column', children: ['card_0'] },
        { id: 'card_0', component: 'Card', child: 'col_0' },
        {
          id: 'col_0',
          component: 'Column',
          children: ['title_0', 'route_0', 'time_0', 'btn_0'],
        },
        { id: 'title_0', component: 'Text', text: '### UA flight UA204' },
        {
          id: 'route_0',
          component: 'Text',
          text: 'SFO → SEA • 120 min • Boeing 737',
        },
        {
          id: 'time_0',
          component: 'Text',
          text: 'Depart 09:00 • Arrive 11:00 • Gate F11',
        },
        {
          id: 'btn_0',
          component: 'Button',
          child: 'btn_label_0',
          action: {
            event: { name: 'flightSelect', context: { flightId: 'UA204' } },
          },
        },
        { id: 'btn_label_0', component: 'Text', text: 'Select' },
      ],
      dataModel: {},
    },
  },
  {
    version: '1.0',
    createSurface: {
      surfaceId: 'confirmation',
      catalogId:
        'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
      components: [
        { id: 'root', component: 'Column', children: ['card'] },
        { id: 'card', component: 'Card', child: 'card_col' },
        {
          id: 'card_col',
          component: 'Column',
          children: [
            'title',
            'route_text',
            'time_text',
            'gate_text',
            'party_text',
            'modify',
          ],
        },
        { id: 'title', component: 'Text', text: '## UA flight UA204' },
        { id: 'route_text', component: 'Text', text: 'SFO → SEA • Boeing 737' },
        { id: 'time_text', component: 'Text', text: '09:00 → 11:00' },
        { id: 'gate_text', component: 'Text', text: 'Gate F11' },
        {
          id: 'party_text',
          component: 'Text',
          text: '3 passengers  •  Business',
        },
        {
          id: 'modify',
          component: 'Button',
          child: 'modify_label',
          action: {
            event: { name: 'modifySearch', context: { formId: 'booking' } },
          },
        },
        { id: 'modify_label', component: 'Text', text: 'Modify search' },
      ],
      dataModel: {},
    },
  },
  {
    version: '1.0',
    createSurface: {
      surfaceId: 'booking',
      catalogId:
        'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
      components: [
        { id: 'root', component: 'Column', children: ['card'] },
        { id: 'card', component: 'Card', child: 'card_col' },
        {
          id: 'card_col',
          component: 'Column',
          children: [
            'title',
            'origin',
            'dest',
            'date',
            'passengers',
            'fare',
            'submit',
          ],
        },
        { id: 'title', component: 'Text', text: '## Book a flight' },
        {
          id: 'origin',
          component: 'ChoicePicker',
          label: 'Origin',
          options: [
            { label: 'LAX', value: 'LAX' },
            { label: 'JFK', value: 'JFK' },
            { label: 'SFO', value: 'SFO' },
            { label: 'ORD', value: 'ORD' },
            { label: 'BOS', value: 'BOS' },
            { label: 'ATL', value: 'ATL' },
            { label: 'DFW', value: 'DFW' },
            { label: 'SEA', value: 'SEA' },
            { label: 'MIA', value: 'MIA' },
            { label: 'DEN', value: 'DEN' },
          ],
          value: { '@path': '/origin' },
          variant: 'mutuallyExclusive',
        },
        {
          id: 'dest',
          component: 'ChoicePicker',
          label: 'Destination',
          options: [
            { label: 'LAX', value: 'LAX' },
            { label: 'JFK', value: 'JFK' },
            { label: 'SFO', value: 'SFO' },
            { label: 'ORD', value: 'ORD' },
            { label: 'BOS', value: 'BOS' },
            { label: 'ATL', value: 'ATL' },
            { label: 'DFW', value: 'DFW' },
            { label: 'SEA', value: 'SEA' },
            { label: 'MIA', value: 'MIA' },
            { label: 'DEN', value: 'DEN' },
          ],
          value: { '@path': '/dest' },
          variant: 'mutuallyExclusive',
        },
        {
          id: 'fare',
          component: 'ChoicePicker',
          label: 'Fare class',
          options: [
            { label: 'Economy', value: 'Economy' },
            { label: 'Premium', value: 'Premium' },
            { label: 'Business', value: 'Business' },
            { label: 'First', value: 'First' },
          ],
          value: { '@path': '/fare_class' },
          variant: 'mutuallyExclusive',
        },
        {
          id: 'date',
          component: 'DateTimeInput',
          label: 'Departure date (YYYY-MM-DD)',
          value: { '@path': '/date' },
          enableDate: true,
        },
        {
          id: 'passengers',
          component: 'TextField',
          label: 'Passengers',
          value: { '@path': '/passengers' },
          variant: 'number',
        },
        {
          id: 'submit',
          component: 'Button',
          child: 'submit_label',
          variant: 'primary',
          action: {
            event: {
              name: 'bookingSubmit',
              context: {
                formId: 'booking',
                origin: { '@path': '/origin' },
                dest: { '@path': '/dest' },
                date: { '@path': '/date' },
                passengers: { '@path': '/passengers' },
                fare_class: { '@path': '/fare_class' },
              },
            },
          },
        },
        { id: 'submit_label', component: 'Text', text: 'Search flights' },
      ],
      dataModel: {
        origin: ['SFO'],
        dest: ['SEA'],
        date: '2027-02-17',
        passengers: 3,
        fare_class: ['Business'],
      },
    },
  },
];
export const recipes: {
  name: string;
  title: string;
  description: string;
  guide: string;
  frames: [Example['frame'], ...Inbound[]];
}[] = [
  {
    name: 'Trip',
    title: 'Update a surface as messages arrive',
    description:
      'Apply the data patch to change Lyon to Paris. Then replace the root component to add a Save button. Both messages target the same surface.',
    guide: 'guides/message-protocol',
    frames: [
      {
        version: '1.0',
        createSurface: {
          surfaceId: 'trip',
          catalogId:
            'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
          dataModel: { city: 'Lyon' },
        },
      },
      {
        version: '1.0',
        updateComponents: {
          surfaceId: 'trip',
          components: [
            { id: 'root', component: 'Text', text: { '@path': '/city' } },
          ],
        },
      },
      {
        version: '1.0',
        updateDataModel: { surfaceId: 'trip', path: '/city', value: 'Paris' },
      },
      {
        version: '1.0',
        updateComponents: {
          surfaceId: 'trip',
          components: [
            { id: 'root', component: 'Column', children: ['city', 'save'] },
            { id: 'city', component: 'Text', text: { '@path': '/city' } },
            {
              id: 'save',
              component: 'Button',
              child: 'saveLabel',
              action: {
                event: {
                  name: 'saveTrip',
                  userMessage: 'Save trip',
                  context: { city: { '@path': '/city' } },
                },
              },
            },
            { id: 'saveLabel', component: 'Text', text: 'Save trip' },
          ],
        },
      },
    ],
  },
  {
    name: 'Repeat',
    title: 'Patch one row at a time',
    description:
      'Edit Ada’s name, then apply the patch. The field binds to name relative to its row. The incoming path /guests/1/name updates only the second guest.',
    guide: 'guides/data-model',
    frames: [
      {
        version: '1.0',
        createSurface: {
          surfaceId: 'trip',
          catalogId:
            'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
          dataModel: { guests: [{ name: 'Ada' }, { name: 'Grace' }] },
          components: [
            {
              id: 'root',
              component: 'Column',
              children: { path: '/guests', componentId: 'name' },
            },
            {
              id: 'name',
              component: 'TextField',
              label: 'Guest',
              value: { '@path': 'name' },
            },
          ],
        },
      },
      {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'trip',
          path: '/guests/1/name',
          value: 'Lin',
        },
      },
    ],
  },
  {
    name: 'Check',
    title: 'Validate before sending an action',
    description:
      'The field and button share a required check. Enter a name and save it to see the action your app receives. Validate it again on the server.',
    guide: 'getting-started/quickstart',
    frames: [
      {
        version: '1.0',
        createSurface: {
          surfaceId: 'booking',
          catalogId:
            'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
          dataModel: { guest: '' },
          components: [
            { id: 'root', component: 'Column', children: ['name', 'save'] },
            {
              id: 'name',
              component: 'TextField',
              label: 'Guest',
              value: { '@path': '/guest' },
              '@checks': [
                {
                  condition: {
                    '@call': 'required',
                    args: { value: { '@path': '/guest' } },
                  },
                  message: 'Enter a guest name.',
                },
              ],
            },
            {
              id: 'save',
              component: 'Button',
              child: 'title',
              '@checks': [
                {
                  condition: {
                    '@call': 'required',
                    args: { value: { '@path': '/guest' } },
                  },
                  message: 'Enter a guest name.',
                },
              ],
              action: {
                event: {
                  name: 'saveGuest',
                  context: { guest: { '@path': '/guest' } },
                },
              },
            },
            { id: 'title', component: 'Text', text: 'Save guest' },
          ],
        },
      },
    ],
  },
];
