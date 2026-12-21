import { releaseScenario } from '../release-0-4-0/scenario';

/**
 * Every value the json-render vs A2UI post's figures show. `scenario.spec.ts`
 * checks them against the examples they come from: the json-render dashboard
 * (through the 0.4.0 release post's scenario, which already checks it), the
 * React render events guide, and the A2UI booking form example. The A2UI card
 * envelopes are validated against the vendored v0.9 schemas.
 */
const { label, latest, rateElement } = releaseScenario.dashboard;

const catalogId = 'https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json';

/** The values `query_airline_kpis` returns for the on-time card. */
const onTime = { value: latest.value, delta: latest.delta } as const;

export const contractsScenario = {
  card: { label, value: latest.value, delta: latest.delta },
  jsonRender: {
    spec: { root: 'on_time', elements: { on_time: rateElement } },
    state: { on_time: onTime },
    facts: {
      vocabulary: 'Your catalog: stat_card, line_chart, data_grid and the rest.',
      checked: 'Your validator checks the whole spec before anything mounts.',
      values: 'The agent’s state, synced into your render store. $state reads /on_time/value.',
    },
  },
  a2ui: {
    surfaceId: 'on_time',
    catalogId,
    messages: [
      { version: 'v0.9', createSurface: { surfaceId: 'on_time', catalogId } },
      {
        version: 'v0.9',
        updateComponents: {
          surfaceId: 'on_time',
          components: [
            { id: 'root', component: 'Card', child: 'body' },
            { id: 'body', component: 'Column', children: ['label', 'value', 'delta'] },
            { id: 'label', component: 'Text', text: label, variant: 'caption' },
            { id: 'value', component: 'Text', text: { path: '/on_time/value' }, variant: 'h2' },
            { id: 'delta', component: 'Text', text: { path: '/on_time/delta' }, variant: 'caption' },
          ],
        },
      },
      { version: 'v0.9', updateDataModel: { surfaceId: 'on_time', path: '/', value: { on_time: onTime } } },
    ],
    messageLabels: ['Message 1 · createSurface', 'Message 2 · updateComponents', 'Message 3 · updateDataModel'],
    facts: {
      vocabulary: 'The basic catalog: Card, Column, Text and the rest, or a catalog you register.',
      checked: 'The renderer applies one message at a time. An unknown component falls back.',
      values: 'The surface’s data model, written by updateDataModel. { path } reads /on_time/value.',
    },
  },
  press: {
    jsonRender: {
      source: 'React render events guide',
      buttonLabel: 'Save trip',
      element: {
        type: 'Button',
        props: {},
        on: {
          press: {
            action: 'saveTrip',
            params: { destination: { $state: '/city' } },
            onSuccess: { set: { '/status': 'Saved' } },
            onError: { set: { '/status': '$error.message' } },
          },
        },
      },
      state: { city: 'Portland', status: 'Draft' },
      handlerCall: 'saveTrip({ destination: "Portland", source: "editor" })',
      handlerParams: { destination: 'Portland', source: 'editor' },
      statusAfter: 'Saved',
      outcome: [
        'Your saveTrip handler runs in the browser.',
        'onSuccess writes Saved to /status.',
        'The agent hears nothing unless your handler sends it a message.',
      ],
      announcement: 'Your saveTrip handler ran and the status now reads Saved.',
    },
    a2ui: {
      source: 'A2UI booking form example',
      buttonLabel: 'Search flights',
      element: {
        id: 'submit',
        component: 'Button',
        child: 'submit_label',
        variant: 'primary',
        action: {
          event: {
            name: 'bookingSubmit',
            context: {
              formId: 'booking',
              origin: { path: '/origin' },
              dest: { path: '/dest' },
              date: { path: '/date' },
              passengers: { path: '/passengers' },
              fare_class: { path: '/fare_class' },
            },
          },
        },
      },
      dataModel: { origin: ['SFO'], dest: ['JFK'], date: '2026-09-01', passengers: 2, fare_class: ['Economy'] },
      /** The message the renderer sends; the timestamp is whenever the person presses. */
      message: {
        version: 'v0.9',
        action: {
          name: 'bookingSubmit',
          surfaceId: 'booking',
          sourceComponentId: 'submit',
          timestamp: '2026-08-26T15:00:00.000Z',
          context: {
            formId: 'booking',
            origin: ['SFO'],
            dest: ['JFK'],
            date: '2026-09-01',
            passengers: 2,
            fare_class: ['Economy'],
          },
          label: 'Search flights',
        },
      },
      outcome: [
        'The action goes back to the agent as a message.',
        'The graph’s route() sees bookingSubmit and runs search_flights.',
        'The agent answers with a new surface, results.',
      ],
      announcement: 'The action went to the agent, which answers with the results surface.',
    },
  },
} as const;
