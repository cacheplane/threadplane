// The page of e2e/view.ts. It mounts the package's own renderer, style sheet
// and chat registrations from source, in React and in Angular. Only the
// guest is replaced, as in the unit tests: layout, pointer capture, the SVG
// matrix and the cascade are the browser's.
import '@angular/compiler';
import {
  createComponent,
  provideZonelessChangeDetection,
  type Type,
} from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  AnswerError,
  AnswerOptions,
  Frame,
  Program,
  ViewItem,
} from '../src/api';
import type { AnswerBindingOptions } from '../src/binding';
import {
  AnswerViewComponent,
  IntelligentAnswerComponent,
  intelligentUiRenderer,
} from '../src/angular';
import {
  AnswerView,
  IntelligentAnswer,
  intelligentUi,
  type InteractivePart,
} from '../src/react';

const items: ViewItem[] = [
  { tag: 'stack', depth: 0 },
  { tag: 'svg', depth: 1, width: 200, height: 100, label: 'Board', pointer: true },
  {
    tag: 'circle',
    depth: 2,
    cx: 20,
    cy: 30,
    r: 8,
    fill: 'signal',
    label: 'Handle',
    pointer: true,
    keyboard: true,
  },
];
const board: Frame = { revision: 1, nodes: [{ type: 'view', items }] };
const slider = (label: string): Frame => ({
  revision: 1,
  nodes: [{ type: 'slider', label, value: 30, min: 1, max: 100 }],
});
const programs: Program[] = [
  { kind: 'init', selective: true, revision: 1, source: 'fixture' },
];
const body =
  'function Answer() {\n  const [n, setN] = useState(2)\n  return (\n    <stack>\n      <input label="Count" type="range" min={0} max={10} value={n} onChange={setN} />\n      <text>{n * 3 + " pieces"}</text>\n    </stack>\n  )\n}';
const part: InteractivePart = {
  type: 'interactive',
  key: '0:0',
  index: 0,
  position: 1,
  epoch: 0,
  source: body,
  phase: 'complete',
};
const labels = {
  incomplete: 'Unfinished',
  unavailable: 'Broken',
  retry: 'Again',
};

type Outcome = 'frame' | 'none' | 'fail';
function runtime(outcome: Outcome, label = 'Copies'): AnswerBindingOptions {
  return {
    loadRuntime: async () => ({
      readAnswerStream: () => Promise.reject(Error('Not used')),
      createAnswer({ onFrame, onError }: AnswerOptions) {
        return {
          input: () => undefined,
          dispose: () => undefined,
          install(program: Program) {
            if (outcome === 'none') return;
            onFrame({ ...slider(label), revision: program.revision });
            if (outcome === 'fail')
              queueMicrotask(() =>
                onError({ code: 'guest-failed', revision: 1 } as AnswerError)
              );
          },
          whenFrame: () =>
            outcome === 'none' ? new Promise<never>(() => undefined) : Promise.resolve(),
        };
      },
    }),
  } as unknown as AnswerBindingOptions;
}

const sent: Record<string, [number, number][]> = { react: [], angular: [] };
Object.assign(window, { sent });
function place(name: string, style = '') {
  const host = document.createElement('div');
  host.dataset['case'] = name;
  host.setAttribute('style', 'width: 400px; margin: 8px;' + style);
  document.body.append(host);
  return host;
}
const tinted = '--tp-answer-tint: rgb(1, 2, 3);';

// React.
const react = (name: string, node: ReactNode, style?: string) =>
  createRoot(place('react-' + name, style)).render(node);
react(
  'drag',
  createElement(AnswerView, {
    frame: board,
    input: (index, code) => void sent['react'].push([index, code]),
  })
);
react('ready', createElement(IntelligentAnswer, { source: programs, options: runtime('frame') }));
react('pending', createElement(IntelligentAnswer, { source: programs, options: runtime('none') }));
react('failed', createElement(IntelligentAnswer, { source: programs, options: runtime('fail'), labels }));
react(
  'chat',
  intelligentUi({ accepts: () => true, options: runtime('frame', 'Count') }).render({
    part,
    message: { id: 'a' },
    labels,
  }),
  tinted
);

// Angular.
const app = await createApplication({
  providers: [provideZonelessChangeDetection()],
});
function angular<T>(
  name: string,
  type: Type<T>,
  inputs: Record<string, unknown>,
  style?: string
) {
  const hostElement = document.createElement('div');
  place('angular-' + name, style).append(hostElement);
  const ref = createComponent(type, {
    environmentInjector: app.injector,
    hostElement,
  });
  for (const [key, value] of Object.entries(inputs)) ref.setInput(key, value);
  app.attachView(ref.hostView);
  ref.changeDetectorRef.detectChanges();
}
angular('drag', AnswerViewComponent, {
  frame: board,
  input: (index: number, code: number) => void sent['angular'].push([index, code]),
});
angular('ready', IntelligentAnswerComponent, { source: programs, options: runtime('frame') });
angular('pending', IntelligentAnswerComponent, { source: programs, options: runtime('none') });
angular('failed', IntelligentAnswerComponent, { source: programs, options: runtime('fail'), labels });
const slot = intelligentUiRenderer({
  accepts: () => true,
  options: runtime('frame', 'Count'),
});
angular(
  'chat',
  slot.component,
  { part, message: { id: 'a' }, options: slot.options, labels },
  tinted
);
Object.assign(window, { mounted: true });
