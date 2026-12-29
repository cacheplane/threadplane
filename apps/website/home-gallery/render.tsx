import { BedDouble, ListChecks, Wallet } from 'lucide-react';
import { useCallback } from 'react';
import { RenderSpec, type RenderEvent } from '@threadplane/react/render';
import { registry } from '../render-gallery/react';
import {
  catalog,
  functions,
  type Example as GalleryItem,
  type Point,
} from '../render-gallery/examples';
import type { Example, Framework } from './types';

type Spec = GalleryItem['spec'];
type Snapshot = Extract<RenderEvent, { type: 'stateChange' }>['snapshot'];

function specFor(name: GalleryItem['name']) {
  const item = catalog.examples.find((example) => example.name === name);
  if (!item) throw new Error('Missing json-render example ' + name);
  return item.spec;
}

const stay = specFor('Card');
const spending = specFor('BarChart');
const packing = specFor('Task');
const points = spending.elements.view.props.points as readonly Point[];

const priceSource = `export const functions = {
  totalPrice: ({ nights, rate }: Record<string, unknown>) =>
    '€' + Number(nights) * Number(rate),
};`;

function hostSource(id: string, name: string, fw: Framework, price: boolean) {
  const imports = `import { registry } from './views';
import spec from './spec.json';${
    price ? "\nimport { functions } from './price';" : ''
  }`;

  if (fw === 'angular')
    return `import { Component } from '@angular/core';
import {
  RenderSpecComponent,
} from '@threadplane/angular/render';
${imports}

@Component({
  selector: 'app-${id}',
  imports: [RenderSpecComponent],
  template: \`
    <render-spec
      [spec]="spec"
      [registry]="registry"${price ? '\n      [functions]="functions"' : ''}
    />
  \`,
})
export class ${name} {
  readonly spec = spec;
  readonly registry = registry;${
    price ? '\n  readonly functions = functions;' : ''
  }
}`;

  return `import { RenderSpec } from '@threadplane/react/render';
${imports}

export function ${name}() {
  return (
    <RenderSpec
      spec={spec}
      registry={registry}${price ? '\n      functions={functions}' : ''}
    />
  );
}`;
}

function registrySource(spec: Spec, fw: Framework) {
  const names = [
    ...new Set(Object.values(spec.elements).map((view) => view.type)),
  ].join(', ');
  const views = `import {
  ${names},
} from './components';`;

  if (fw === 'angular')
    return `import {
  defineAngularRegistry,
} from '@threadplane/angular/render';
${views}

export const registry = defineAngularRegistry({
  ${names},
});`;

  return `import type {
  ReactRenderRegistry,
} from '@threadplane/react/render';
${views}

export const registry = {
  ${names},
} satisfies ReactRenderRegistry;`;
}

function renderExample(
  description: Pick<Example, 'id' | 'label' | 'Icon' | 'question' | 'reply'>,
  name: string,
  spec: Spec,
  signal: (snapshot: Snapshot) => string
): Example {
  const price = spec === stay;
  return {
    ...description,
    initialSignal: signal(spec.state ?? {}),
    sources: (fw) => ({
      Threadplane: hostSource(description.id, name, fw, price),
      Registry: registrySource(spec, fw),
      Spec: spec,
      ...(price ? { Price: priceSource } : {}),
    }),
    View: function Preview({ report }) {
      const observe = useCallback(
        (event: RenderEvent) => {
          if (event.type === 'stateChange') report(signal(event.snapshot));
        },
        [report]
      );
      return (
        <div className="native react">
          <RenderSpec
            spec={spec}
            registry={registry}
            functions={price ? functions : undefined}
            onEvent={observe}
          />
        </div>
      );
    },
  };
}

export const examples: Example[] = [
  renderExample(
    {
      id: 'stay',
      label: 'Stay total',
      Icon: BedDouble,
      question: 'What would a few nights in Alfama cost?',
      reply:
        'I found a guesthouse for €180 a night. How long would you like to stay?',
    },
    'Stay',
    stay,
    ({ nights }) =>
      '/nights → ' +
      nights +
      '   ·   ' +
      functions.totalPrice({ nights, rate: 180 })
  ),
  renderExample(
    {
      id: 'spending',
      label: 'Daily spending',
      Icon: Wallet,
      question: 'Which day did I spend the most in Lisbon?',
      reply: 'Thursday, at €124. Select another day to compare.',
    },
    'Spending',
    spending,
    ({ day }) => '/day → ' + day + '   ·   ' + points[Number(day)].label
  ),
  renderExample(
    {
      id: 'packing',
      label: 'Checklist',
      Icon: ListChecks,
      question: 'What’s left to do before my trip?',
      reply: (signal) => {
        switch (Number.parseInt(signal, 10)) {
          case 0:
            return 'Here are the three things to do before you leave.';
          case 2:
            return 'Just one thing left before you go.';
          case 3:
            return 'All three are done. Enjoy Lisbon!';
          default:
            return 'Two things left. Check them off as you go.';
        }
      },
    },
    'Checklist',
    packing,
    ({ tasks }) => {
      const items = tasks as readonly { done: boolean }[];
      return (
        items.filter((task) => task.done).length +
        ' of ' +
        items.length +
        ' complete'
      );
    }
  ),
];
