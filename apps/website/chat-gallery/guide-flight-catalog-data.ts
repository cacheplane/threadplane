import { basicCatalogId } from '@threadplane/a2ui';
import { foundationCatalogId } from '@threadplane/a2ui/foundation';

export const question = 'Can I set a fare alert for Portland?';

export function fareAlert(variant: string) {
  const alerts = { id: 'alerts', label: 'Price alerts' };
  const binding = { '@path': '/alerts' };
  return JSON.stringify({
    version: '1.0',
    createSurface: {
      surfaceId: 'fares',
      catalogId: basicCatalogId,
      dataModel: { fare: 240, alerts: true },
      components: [
        { id: 'root', component: 'Card', child: 'preferences' },
        {
          id: 'preferences',
          component: 'Column',
          children: ['summary', 'fare', 'alerts'],
        },
        {
          id: 'summary',
          component: 'Text',
          text: {
            '@call': 'formatString',
            args: { value: 'SFO → PDX · $${/fare} or less' },
          },
        },
        {
          id: 'fare',
          component: 'Slider',
          label: 'Max fare (USD)',
          min: 100,
          max: 500,
          steps: 40,
          value: { '@path': '/fare' },
        },
        variant === 'foundation'
          ? {
              ...alerts,
              '@catalogId': foundationCatalogId,
              component: 'Switch',
              checked: binding,
            }
          : { ...alerts, component: 'CheckBox', value: binding },
      ],
    },
  });
}
