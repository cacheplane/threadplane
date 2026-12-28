import { useState, useEffect } from 'react';
import type { A2uiRuntime, Inbound, Outbound } from '@threadplane/a2ui';
import { useApplication } from '../galleries/application';
import {
  product,
  Hero,
  Pair,
  Feature,
  Code,
  Examples,
  Example,
  Gallery,
  format,
  useFramework,
  Switch,
} from '../galleries/product';
import {
  basic,
  Pair as Surface,
  type Session,
  type Catalog,
} from './renderers';
import { loadCatalog, usage } from './gallery';
import { flights, recipes } from './scenarios';
type Item = Catalog['examples'][number];
function View({
  session,
  item,
  ready,
  send,
}: {
  session: Session;
  item: Item;
  send?: (frame: Outbound) => void;
  ready?: (r: A2uiRuntime) => void;
}) {
  const [message, set] = useState('');
  return (
    <>
      <Surface
        {...session}
        example={item}
        onRuntime={ready}
        onSend={send}
        onAction={set}
        framework={useFramework()}
        theme="light"
      />
      {message && <output>{message}</output>}
    </>
  );
}
function find(name: string) {
  const item = basic.examples.find((e) => e.name === name);
  if (!item) throw new Error('Missing Basic example ' + name);
  return item;
}
function code(item: Item, catalog: Catalog, fw: 'angular' | 'react') {
  const extension = catalog.name === 'Foundation';
  const setup = extension
    ? `import { experimentalFoundation } from '@threadplane/${fw}/a2ui/foundation';
${
  fw === 'react'
    ? "import '@threadplane/react/a2ui/foundation/styles.css';\n"
    : ''
}
const extension = experimentalFoundation();
`
    : '';
  const common = `import { createA2uiRuntime } from '@threadplane/a2ui';
import frame from './surface.json';
${setup}`;
  const init = `createA2uiRuntime({
    ${
      extension ? '...extension.runtime,\n    ' : ''
    }send: message => console.log(message),
  })`;
  const view = usage(item, catalog.name, fw)[fw];
  const snippet =
    fw === 'angular'
      ? `import { Component, OnDestroy } from '@angular/core';
import { A2uiSurfaceComponent } from '@threadplane/angular/a2ui';
${common}
@Component({
  selector: 'app-surface',
  standalone: true,
  imports: [A2uiSurfaceComponent],
  template: \`
    ${view.replaceAll('\n', '\n    ')}
  \`,
})
export class SurfaceComponent implements OnDestroy {
  ${
    extension ? 'readonly extension = extension;\n  ' : ''
  }readonly runtime = ${init};

  constructor() {
    this.runtime.apply(frame);
  }

  ngOnDestroy() {
    this.runtime.dispose();
  }
}`
      : `import { useEffect, useState } from 'react';
import { A2uiSurface } from '@threadplane/react/a2ui';
import '@threadplane/react/a2ui/styles.css';
${common}
export function Surface() {
  const [runtime, setRuntime] =
    useState<ReturnType<typeof createA2uiRuntime>>();

  useEffect(() => {
    const session = ${init.replaceAll('\n', '\n  ')};
    session.apply(frame);
    setRuntime(session);
    return () => session.dispose();
  }, []);

  if (!runtime) return null;
  return (
    ${view.replaceAll('\n', '\n    ')}
  );
}`;
  return { 'surface.json': format(item.frame), [fw]: snippet };
}
const names = ['Slider', 'ChoicePicker', 'Card', 'Tabs'];
function Binding({ session }: { session: Session }) {
  const [runtime, set] = useState<A2uiRuntime>(),
    [budget, update] = useState(180);
  const slider = find('Slider');
  useEffect(() => {
    if (!runtime) return;
    const read = () =>
      update(
        Number(runtime.model(slider.frame.createSurface.surfaceId)?.budget)
      );
    read();
    return runtime.subscribe(read);
  }, [runtime, slider]);
  return (
    <Feature title="How does the slider update the model?">
      <p>
        The slider reads and writes <code>/budget</code> on the surface. Drag it
        to change the value locally, or apply a patch as the agent would.
      </p>
      <div className="pd-cols">
        <div className="pd-view preview-frame">
          <View session={session} item={slider} ready={set} />
          <div
            className="a2ui-patches"
            role="group"
            aria-label="Apply updateDataModel"
          >
            {[120, 180, 320].map((value) => (
              <button
                key={value}
                aria-pressed={value === budget}
                onClick={() =>
                  runtime?.apply({
                    version: '1.0',
                    updateDataModel: {
                      surfaceId: slider.frame.createSurface.surfaceId,
                      path: '/budget',
                      value,
                    },
                  })
                }
              >
                Apply €{value}
              </button>
            ))}
          </div>
        </div>
        <div className="pd-trace">
          <div>
            <b>
              <a href="https://a2ui.org/specification/v1.0-basic-catalog-implementation-guide/#slider">
                Slider ↗
              </a>
            </b>
            <code>{'value: { "@path": "/budget" }'}</code>
          </div>
          <div>
            <b>
              <a href="https://a2ui.org/concepts/data-binding/#two-way-binding-to-dynamic-values">
                Two-way binding ↗
              </a>
            </b>
            <code>runtime.model("example-slider")?.budget</code>
          </div>
          <div>
            <b>Data model</b>
            <code>{format({ budget })}</code>
          </div>
        </div>
      </div>
    </Feature>
  );
}
function Scenario({
  session,
  frames,
}: {
  session: Session;
  frames: [Item['frame'], ...Inbound[]];
}) {
  const frame = frames[0];
  // A surface with no root needs its first component message before it can render.
  const initial = frame.createSurface.components?.length ? 0 : 1;
  const [runtime, setRuntime] = useState<A2uiRuntime>();
  const [model, setModel] = useState('');
  const [sent, onSend] = useState<Outbound>();
  const [index, select] = useState(initial);
  const [revision, reset] = useState(0);
  const firstUpdate = initial ? frames[1] : undefined;
  useEffect(() => {
    if (!runtime) return;
    if (firstUpdate) runtime.apply(firstUpdate);
    const read = () =>
      setModel(format(runtime.model(frame.createSurface.surfaceId) ?? {}));
    read();
    return runtime.subscribe(read);
  }, [runtime, frame, firstUpdate]);
  const next = frames[index + 1];
  const current = frames[index];
  const sources: Record<string, string> = { JSON: format(current) };
  if (model && model !== '{}') sources.Model = model;
  if (frames.length > 1) sources.Messages = format(frames);
  return (
    <div className="pd-pair">
      <div className="pd-stage">
        <div className="pd-view preview-frame">
          <View
            key={revision}
            session={session}
            item={{
              name: frame.createSurface.surfaceId,
              group: 'Featured',
              frame,
            }}
            ready={setRuntime}
            send={onSend}
          />
          {frames.length > 1 && (
            <div className="pd-line">
              {next && (
                <button
                  onClick={() => {
                    runtime?.apply(next);
                    select(index + 1);
                    onSend(undefined);
                  }}
                >
                  Apply{' '}
                  {'updateDataModel' in next
                    ? 'updateDataModel'
                    : 'updateComponents'}{' '}
                  →
                </button>
              )}
              <button
                onClick={() => {
                  select(initial);
                  onSend(undefined);
                  reset(revision + 1);
                }}
              >
                Reset
              </button>
            </div>
          )}
          {sent && (
            <div className="a2ui-action" aria-live="polite">
              <Code
                sources={{
                  ['action' in sent ? sent.action.name : 'Outbound']:
                    format(sent),
                }}
              />
            </div>
          )}
        </div>
      </div>
      <Code sources={sources} />
    </div>
  );
}
function Page() {
  const app = useApplication(),
    [stage, select] = useState(0),
    fw = useFramework();
  if (!app) return null;
  const session = { app, catalog: basic };
  return (
    <>
      <Hero names={names}>
        {(i) => (
          <Pair sources={code(find(names[i]), basic, fw)}>
            <View session={session} item={find(names[i])} />
          </Pair>
        )}
      </Hero>
      <Binding session={session} />
      <Examples title="Book a flight">
        <p className="a2ui-caption">
          Explore four surfaces from a recorded flight search. Edit the form and
          press Search flights to inspect the outbound action. The results and
          confirmation show the original itinerary.
        </p>
        <Switch
          names={['Search', 'Results', 'Confirmation', 'Edit search']}
          index={stage}
          onChange={select}
        />
        <Scenario
          key={fw + stage}
          session={session}
          frames={[flights[stage]]}
        />
      </Examples>
      <Examples title="From the first message to the last edit">
        {recipes.map((r) => (
          <Example title={r.title} key={r.name}>
            <p className="a2ui-caption">
              {r.description}{' '}
              <a href={'/docs/' + fw + '/a2ui/' + r.guide}>Read the guide ↗</a>
            </p>
            <Scenario key={fw} session={session} frames={r.frames} />
          </Example>
        ))}
      </Examples>
    </>
  );
}
function Grid({
  catalog,
  select,
}: {
  catalog: Catalog;
  select: (i: number) => void;
}) {
  const app = useApplication(catalog.providers),
    fw = useFramework();
  return (
    app && (
      <Gallery
        library="a2ui"
        catalog={catalog.name}
        items={catalog.examples}
        options={
          <Switch
            names={['Basic', 'Foundation · Experimental']}
            index={catalog === basic ? 0 : 1}
            onChange={select}
          />
        }
        render={(item) => <View session={{ app, catalog }} item={item} />}
        code={(e) => code(e, catalog, fw)}
      />
    )
  );
}
function Components() {
  const fw = useFramework();
  const [catalog, change] = useState(basic),
    [index, select] = useState(0),
    [error, set] = useState(false);
  useEffect(() => {
    let active = true;
    loadCatalog(index ? 'Foundation' : 'Basic')
      .then((c) => {
        if (active) change(c);
      })
      .catch(() => {
        if (active) {
          set(true);
          select(0);
        }
      });
    return () => {
      active = false;
    };
  }, [index]);
  return (
    <>
      {error && <p role="alert">Foundation failed to load.</p>}
      <Grid
        key={catalog.name}
        catalog={catalog}
        select={(i) => {
          set(false);
          select(i);
        }}
      />
      <div className="pd-links">
        <a href={'/docs/' + fw + '/chat/a2ui/catalog'}>
          Customize the catalog ↗
        </a>
        <a href={'/docs/' + fw + '/chat/a2ui/overview'}>
          Render a surface in chat ↗
        </a>
        <a href={'/docs/' + fw + '/a2ui/guides/message-protocol'}>
          Message protocol ↗
        </a>
      </div>
    </>
  );
}
product('a2ui', Page, Components);
