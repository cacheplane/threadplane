import { useCallback, useState } from 'react';
import type { ApplicationRef } from '@angular/core';
import type { RenderEvent } from '@threadplane/angular/render';
import { useApplication } from '../galleries/application';
import {
  product,
  Hero,
  Pair,
  Feature,
  Examples,
  Example,
  Gallery,
  format,
  useFramework,
  FrameworkSwitch,
} from '../galleries/product';
import { Pair as Render } from './gallery';
import {
  catalog,
  functions,
  type Example as Item,
  type Name,
} from './examples';
import angularSource from './angular.ts.txt';
import reactSource from './react.tsx.txt';
import exampleSource from './examples.ts.txt';
import viewStyles from './views.css.txt';

type Framework = 'angular' | 'react';
function find(name: Name) {
  const item = catalog.examples.find((e) => e.name === name);
  if (!item) throw new Error('Missing example ' + name);
  return item;
}
function combine(name: Name, ...others: Name[]): Item {
  const specs = [name, ...others].map((n) => find(n).spec);
  return {
    ...find(name),
    spec: {
      root: 'trip',
      elements: {
        trip: { type: 'Stack', props: {}, children: specs.map((s) => s.root) },
        ...Object.assign({}, ...specs.map((s) => s.elements)),
      },
      state: Object.assign({}, ...specs.map((s) => s.state)),
    },
  };
}
const guest = combine('TextField', 'Checkbox');
const itinerary = combine('Stack', 'Task', 'Button');
const names: Name[] = ['BarChart', 'Card', 'Task', 'Slider'];

function Preview({
  app,
  item,
  onEvent,
}: {
  app: ApplicationRef;
  item: Item;
  onEvent?: (event: RenderEvent) => void;
}) {
  const [message, set] = useState('');
  return (
    <>
      <Render
        app={app}
        example={item}
        framework={useFramework()}
        onAction={set}
        onEvent={onEvent}
      />
      {message && <output>{message}</output>}
    </>
  );
}

// Inline the gallery-only dependencies so the copied views file stands alone.
function views(source: string) {
  const names = catalog.examples
    .map((e) => JSON.stringify(e.name))
    .join('\n  | ');
  const helpers = exampleSource.slice(
    exampleSource.indexOf('export type Point')
  );
  return source.replace(
    /^import .* from '\.\/examples';$/m,
    '\ntype Name =\n  | ' + names + ';\n' + helpers.trim()
  );
}
const registries = { angular: views(angularSource), react: views(reactSource) };
function host(item: Item, fw: Framework) {
  const data = JSON.stringify(item.spec);
  const functions = data.includes('"$computed"')
    ? data.includes('"totalPrice"')
      ? `const functions = {
  totalPrice: ({ nights, rate }: Record<string, unknown>) =>
    '€' + Number(nights) * Number(rate),
};`
      : `const functions = {
  greeting: ({ name }: Record<string, unknown>) =>
    name ? 'Welcome, ' + name + '!' : 'Welcome!',
};`
    : '';
  const handler = data.includes('"action"')
    ? data.includes('"loadFare"')
      ? `loadFare: () => announce('Fare loaded'),`
      : `saveTrip: ({ city }: Record<string, unknown>) =>
    announce(String(city) + ' trip saved in this demo'),`
    : '';
  if (fw === 'angular')
    return `import { Component${
      handler ? ', signal' : ''
    } } from '@angular/core';
import { RenderSpecComponent } from '@threadplane/angular/render';
import { registry } from './views';
import spec from './spec.json';

@Component({
  selector: 'app-preview',
  host: { class: 'trip-demo' },
  imports: [RenderSpecComponent],
  template: \`
    <render-spec
      [spec]="spec"
      [registry]="registry"${
        functions ? '\n      [functions]="functions"' : ''
      }${handler ? '\n      [handlers]="handlers"' : ''}
    />${handler ? '\n    <output>{{ message() }}</output>' : ''}
  \`,
})
export class Preview {
  readonly spec = spec;
  readonly registry = registry;${
    functions
      ? '\n  ' +
        functions.replace('const ', 'readonly ').replaceAll('\n', '\n  ')
      : ''
  }${
      handler
        ? `
  readonly message = signal('');
  readonly handlers = {
    ${handler
      .replace('announce(', 'this.message.set(')
      .replaceAll('\n', '\n    ')}
  };`
        : ''
    }
}`;
  return `'use client';

${
  handler ? "import { useState } from 'react';\n" : ''
}import { RenderSpec } from '@threadplane/react/render';
import { registry } from './views';
import spec from './spec.json';
${functions ? '\n' + functions + '\n' : ''}
export default function Preview() {${
    handler
      ? `
  const [message, announce] = useState('');
  const handlers = {
    ${handler.replaceAll('\n', '\n    ')}
  };`
      : ''
  }
  return (
    <div className="trip-demo">
      <RenderSpec
        spec={spec}
        registry={registry}${
          functions ? '\n        functions={functions}' : ''
        }${handler ? '\n        handlers={handlers}' : ''}
      />${handler ? '\n      <output>{message}</output>' : ''}
    </div>
  );
}`;
}
function code(item: Item, fw: Framework) {
  return {
    'spec.json': format(item.spec),
    [fw]: host(item, fw),
    [fw === 'angular' ? 'views.ts' : 'views.tsx']: registries[fw],
    'Global CSS': viewStyles,
  };
}

function InteractiveSpec({ app, item }: { app: ApplicationRef; item: Item }) {
  const fw = useFramework();
  const [snapshot, setSnapshot] = useState<Readonly<Record<string, unknown>>>(
    item.spec.state ?? {}
  );
  const observe = useCallback((event: RenderEvent) => {
    if (event.type === 'stateChange') setSnapshot(event.snapshot);
  }, []);
  return (
    <Pair sources={{ ...code(item, fw), State: format(snapshot) }}>
      <Preview app={app} item={item} onEvent={observe} />
    </Pair>
  );
}

const stay = find('Card');
function Binding({ app }: { app: ApplicationRef }) {
  const fw = useFramework();
  const [nights, setNights] = useState(Number(stay.spec.state?.nights));
  const observe = useCallback((event: RenderEvent) => {
    if (event.type === 'stateChange') setNights(Number(event.snapshot.nights));
  }, []);
  const total = functions.totalPrice({ nights, rate: 180 });
  return (
    <Feature title="How does the total change?">
      <div className="pd-cols">
        <div className="pd-view preview-frame">
          <Preview app={app} item={stay} onEvent={observe} />
        </div>
        <div className="pd-trace">
          <div>
            <b>Stepper writes to the store</b>
            <code>
              {'$bindState: "/nights"'} → {nights}
            </code>
          </div>
          <div>
            <b>The renderer resolves the argument</b>
            <code>
              {'$state: "/nights"'} → {'{ nights: ' + nights + ', rate: 180 }'}
            </code>
          </div>
          <div>
            <b>StatCard displays the result</b>
            <code>
              {'$computed: "totalPrice"'} → {nights} × €180 → {total}
            </code>
          </div>
        </div>
      </div>
      <p>
        Start with <code>spec.state</code> for a self-contained card. Pass a{' '}
        <a href={'/docs/' + fw + '/render/guides/state-store'}>store</a> when
        two render trees need to share edits.
      </p>
    </Feature>
  );
}
const badge = find('Badge');
const badgeCode = {
  angular: `import { Component, input } from '@angular/core';
import {
  defineAngularRegistry,
  RenderSpecComponent,
} from '@threadplane/angular/render';

@Component({
  template: '<span class="badge">{{text()}}</span>',
})
class Badge {
  readonly text = input.required<string>();
}

@Component({
  selector: 'app-status',
  imports: [RenderSpecComponent],
  template: \`<render-spec [spec]="spec" [registry]="registry" />\`,
})
export class Status {
  readonly registry = defineAngularRegistry({ Badge });
  readonly spec = ${format(badge.spec)};
}`,
  react: `'use client';

import {
  RenderSpec,
  type ReactRenderRegistry,
} from '@threadplane/react/render';

const registry: ReactRenderRegistry = {
  Badge: ({ props }) => (
    <span className="badge">{String(props.text)}</span>
  ),
};

const spec = ${format(badge.spec)};

export default function Status() {
  return <RenderSpec spec={spec} registry={registry} />;
}`,
};
function Registry({ app }: { app: ApplicationRef }) {
  const fw = useFramework();
  return (
    <section className="pd-wrap render-registry">
      <div className="pd-line">
        <h2>Register your first view</h2>
        <FrameworkSwitch />
      </div>
      <Pair
        sources={{ [fw]: badgeCode[fw], 'spec.json': format(badge.spec) }}
        limit={32}
      >
        <Preview app={app} item={badge} />
        <dl>
          <div>
            <dt>root</dt>
            <dd>
              Start at the element named <code>view</code>.
            </dd>
          </div>
          <div>
            <dt>type</dt>
            <dd>
              Look up <code>Badge</code> in your registry.
            </dd>
          </div>
          <div>
            <dt>props</dt>
            <dd>
              Pass <code>Confirmed</code> to the view as <code>text</code>.
            </dd>
          </div>
        </dl>
        <p>
          The gallery uses a sample registry. Bring your own components and
          styles.
        </p>
      </Pair>
    </section>
  );
}
function Page() {
  const app = useApplication(),
    fw = useFramework();
  if (!app) return null;
  const display = (item: Item) => (
    <InteractiveSpec key={fw} item={item} app={app} />
  );
  return (
    <>
      <Hero names={names}>{(i) => display(find(names[i]))}</Hero>
      <Binding app={app} key={fw} />
      <Examples title="Plan a trip to Portugal">
        <Example title="Greet the guest and show breakfast hours">
          {display(guest)}
        </Example>
        <Example title="Check off tasks and save the trip">
          {display(itinerary)}
        </Example>
        <Example title="Show a placeholder until the fare arrives">
          {display(find('PendingFallback'))}
        </Example>
      </Examples>
      <Registry app={app} />
    </>
  );
}
function Catalog() {
  const app = useApplication(),
    fw = useFramework();
  return (
    app && (
      <Gallery
        library="render"
        items={catalog.examples}
        render={(item) => <Preview item={item} app={app} />}
        code={(item) => code(item, fw)}
      />
    )
  );
}
product('render', Page, Catalog);
