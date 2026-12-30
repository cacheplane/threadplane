export const spec = {
  root: 'volume',
  elements: {
    volume: {
      type: 'Volume',
      props: { value: { $bindState: '/volume' } },
    },
  },
};

export const surface = {
  version: '1.0',
  createSurface: {
    surfaceId: 'player',
    catalogId:
      'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
    dataModel: { volume: 60 },
    components: [
      {
        id: 'root',
        component: 'Slider',
        label: 'Volume',
        max: 100,
        steps: 100,
        value: { '@path': '/volume' },
      },
    ],
  },
};

export const quieter = {
  version: '1.0',
  updateDataModel: { surfaceId: 'player', path: '/volume', value: 25 },
};
