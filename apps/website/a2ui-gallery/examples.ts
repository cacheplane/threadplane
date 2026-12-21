import type { A2uiComponent, Inbound, Model } from '@threadplane/a2ui';

export interface Example {
  name: string;
  group: 'Featured' | 'Inputs' | 'Layout' | 'Content';
  frame: Extract<Inbound, { createSurface: unknown }>;
}
export function exampleFactory(catalogId: string) {
  return (
    name: string,
    group: Example['group'],
    components: A2uiComponent[] | Model,
    dataModel: Model = {}
  ): Example => ({
    name,
    group,
    frame: {
      version: '1.0',
      createSurface: {
        catalogId,
        surfaceId: 'example-' + name.toLowerCase(),
        components: Array.isArray(components)
          ? components
          : [component('root', name, components)],
        dataModel,
      },
    },
  });
}
export const component = (
  id: string,
  component: string,
  props: Model
): A2uiComponent => ({ id, component, ...props });
export const text = (id: string, text: string) =>
  component(id, 'Text', { text });
export const path = (key: string) => ({ '@path': '/' + key });
export const action = (name: string) => ({ event: { name } });
export const row = (children: string[], props: Model = {}) =>
  component('root', 'Row', { children, ...props });
export const column = (children: string[], id = 'root') =>
  component(id, 'Column', { children });
export const image = { url: '/media/docs/lisbon.webp' };
export const alt = 'Tram 28 looking out over Lisbon and the Tagus';
export const options = ['Standard', 'Deluxe', 'Suite'].map((label) => ({
  value: label.toLowerCase(),
  label,
}));
export const accessible = (label: string) => ({ '@accessibility': { label } });
export function layouts(add: ReturnType<typeof exampleFactory>) {
  return [
    add('Row', 'Layout', [
      row(['name', 'duration'], { justify: 'spaceBetween', align: 'center' }),
      text('name', '**Lisbon → Porto**'),
      text('duration', '2h 50m'),
    ]),
    add('Column', 'Layout', [
      column(['heading', 'when', 'where']),
      text('heading', '**Trip details**'),
      text('when', 'May 14 – 17, 2027'),
      text('where', 'Alfama, Lisbon'),
    ]),
    add('Divider', 'Layout', [
      column(['line1', 'rule', 'line2']),
      text('line1', '3 nights × €180'),
      component('rule', 'Divider', {}),
      text('line2', '**Total    €540**'),
    ]),
  ];
}
export function content(add: ReturnType<typeof exampleFactory>) {
  return add('Text', 'Content', {
    text: '### Explore Lisbon\nTake the **yellow tram** through *Alfama*.',
  });
}
