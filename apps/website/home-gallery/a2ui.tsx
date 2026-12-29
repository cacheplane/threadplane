import { useLayoutEffect, useState, type CSSProperties } from 'react';
import {
  createA2uiRuntime,
  getByPointer,
  type A2uiRuntime,
} from '@threadplane/a2ui';
import { A2uiSurface } from '@threadplane/react/a2ui';
import {
  ArrowRight,
  Plane,
  RotateCcw,
  SlidersHorizontal,
  UsersRound,
} from 'lucide-react';
import { basicExamples } from '../a2ui-gallery/basic';
import { column, component, path } from '../a2ui-gallery/examples';
import { flights, recipes } from '../a2ui-gallery/scenarios';
import { chatCode } from './chat-code';
import type { Example } from './types';

type Frame = (typeof flights)[number];

function basic(name: string) {
  const surface = basicExamples.find((e) => e.name === name)?.frame
    .createSurface;
  if (!surface?.components?.length) throw new Error('Missing A2UI ' + name);
  return { ...surface, components: surface.components };
}

const card = basic('Card');
const slider = basic('Slider');
const budget: Frame = {
  version: '1.0',
  createSurface: {
    ...card,
    surfaceId: 'lisbon',
    components: [
      ...card.components.map((item) =>
        item.id === 'trip'
          ? column(['city', 'summary', 'budget'], 'trip')
          : item
      ),
      { ...slider.components[0], id: 'budget' },
    ],
    dataModel: slider.dataModel,
  },
};

const repeat = recipes.find((r) => r.name === 'Repeat');
if (!repeat) throw new Error('Missing guest list example');
const [list, patch] = repeat.frames;
const guests: Frame = {
  version: '1.0',
  createSurface: {
    ...list.createSurface,
    components: [
      column(['primary', 'second']),
      component('primary', 'TextField', {
        label: 'Guest 1',
        value: path('guests/0/name'),
      }),
      component('second', 'TextField', {
        label: 'Guest 2',
        value: path('guests/1/name'),
      }),
    ],
  },
};
const flight = flights[1];

function Surface({
  frame,
  watch,
  report,
}: {
  frame: Frame;
  watch?: string;
  report: (signal: string) => void;
}) {
  const [runtime, setRuntime] = useState<A2uiRuntime>();
  const [changed, setChanged] = useState(false);
  const { surfaceId, dataModel } = frame.createSurface;
  useLayoutEffect(() => {
    const session = createA2uiRuntime({
      send(message) {
        if ('action' in message) {
          const { name, context } = message.action;
          report(name + ' → ' + context.flightId);
        }
      },
    });
    session.apply(frame);
    setRuntime(session);
    const read = () => {
      if (!watch) return;
      const value = getByPointer(session.model(surfaceId) ?? {}, watch);
      report(watch + ' → ' + JSON.stringify(value));
    };
    read();
    const unsubscribe = session.subscribe(read);
    return () => {
      unsubscribe();
      session.dispose();
    };
  }, [frame, surfaceId, watch, report]);
  if (!runtime) return null;
  return (
    <div className="native react">
      <A2uiSurface runtime={runtime} surfaceId={surfaceId} />
      {frame === guests && (
        <button
          type="button"
          className="apply"
          onClick={() => {
            runtime.apply(
              changed
                ? {
                    version: '1.0',
                    updateDataModel: { surfaceId, value: dataModel },
                  }
                : patch
            );
            setChanged(!changed);
          }}
        >
          {changed ? (
            <>
              Reset guests <RotateCcw />
            </>
          ) : (
            <>
              Change guest 2 to Lin <ArrowRight />
            </>
          )}
        </button>
      )}
    </div>
  );
}

function sources(name: string, frame: Frame): Example['sources'] {
  const { surfaceId } = frame.createSurface;
  const edit = frame === guests;
  const files =
    `import frame from './surface.json';` +
    (edit ? "\nimport patch from './patch.json';" : '');
  const options =
    frame === flight ? '{ send: message => console.log(message) }' : '';
  const angular = `import { Component, OnDestroy } from '@angular/core';
import { createA2uiRuntime } from '@threadplane/a2ui';
import { A2uiSurfaceComponent } from '@threadplane/angular/a2ui';
${files}

@Component({
  selector: 'app-${surfaceId}',
  imports: [A2uiSurfaceComponent],
  template: \`
    <a2ui-surface
      [runtime]="runtime"
      surfaceId="${surfaceId}"
    />${
      edit
        ? '\n    <button (click)="update()">Change guest 2 to Lin</button>'
        : ''
    }
  \`,
})
export class ${name} implements OnDestroy {
  readonly runtime = createA2uiRuntime(${options});

  constructor() { this.runtime.apply(frame); }${
    edit ? '\n  update() { this.runtime.apply(patch); }' : ''
  }
  ngOnDestroy() { this.runtime.dispose(); }
}`;
  const view = `<A2uiSurface runtime={runtime} surfaceId="${surfaceId}" />`;
  const react = `import { useEffect, useState } from 'react';
import { createA2uiRuntime, type A2uiRuntime } from '@threadplane/a2ui';
import { A2uiSurface } from '@threadplane/react/a2ui';
import '@threadplane/react/a2ui/styles.css';
${files}

export function ${name}() {
  const [runtime, setRuntime] = useState<A2uiRuntime>();

  useEffect(() => {
    const session = createA2uiRuntime(${options});
    session.apply(frame);
    setRuntime(session);
    return () => session.dispose();
  }, []);

  if (!runtime) return null;
  return ${
    edit
      ? `(
    <>
      ${view}
      <button onClick={() => runtime.apply(patch)}>
        Change guest 2 to Lin
      </button>
    </>
  )`
      : view
  };
}`;
  return (framework) => ({
    Threadplane: chatCode(framework, true),
    Runtime: framework === 'angular' ? angular : react,
    Surface: frame,
    ...(edit ? { Patch: patch } : {}),
  });
}

function nightlyLimit(signal: string) {
  return Number(signal.split(' → ')[1] ?? 180);
}

export const examples: Example[] = [
  {
    id: 'budget',
    label: 'Nightly budget',
    Icon: SlidersHorizontal,
    question: 'Can I stay in Lisbon for €180 a night?',
    reply(signal) {
      const limit = nightlyLimit(signal);
      if (limit === 180)
        return 'This guesthouse is right at your limit. Try a different budget to compare.';
      const position = limit < 180 ? 'over' : 'under';
      return `This stay is €${Math.abs(
        180 - limit
      )} ${position} your nightly limit of €${limit}.`;
    },
    initialSignal: '/budget → 180',
    style: (signal) =>
      ({
        '--pct': ((nightlyLimit(signal) - 50) / 450) * 100 + '%',
      } as CSSProperties),
    sources: sources('NightlyBudget', budget),
    View: ({ report }) => (
      <Surface frame={budget} watch="/budget" report={report} />
    ),
  },
  {
    id: 'guests',
    label: 'Guest list',
    Icon: UsersRound,
    question: 'Can I replace Grace with Lin on the guest list?',
    reply: (signal) =>
      signal.endsWith('"Lin"')
        ? 'Lin is now the second guest.'
        : 'I’ll leave the first guest as entered. Confirm the change below.',
    initialSignal: '/guests/1/name → "Grace"',
    sources: sources('Guests', guests),
    View: ({ report }) => (
      <Surface frame={guests} watch="/guests/1/name" report={report} />
    ),
  },
  {
    id: 'flight',
    label: 'Flight selection',
    Icon: Plane,
    question: 'Can I get from San Francisco to Seattle before noon?',
    reply: (signal) =>
      signal === 'flightSelect → UA204'
        ? 'You selected UA204. No ticket has been booked.'
        : 'UA204 lands at 11 am. Would you like that flight?',
    sources: sources('Flight', flight),
    View: ({ report }) => <Surface frame={flight} report={report} />,
  },
];
