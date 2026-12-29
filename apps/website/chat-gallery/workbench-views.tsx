import {
  basicCatalogId,
  createA2uiRuntime,
  type A2uiRuntime,
} from '@threadplane/a2ui/v1';
import { ArrowLeftRight } from 'lucide-react';
import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from 'react';
import { registerPreview } from '../galleries/landing';

const AngularView = lazy(() => import('./workbench-views-angular'));
const ReactView = lazy(() => import('./workbench-views-react'));

const visit = {
  version: '1.0',
  createSurface: {
    surfaceId: 'visit',
    catalogId: basicCatalogId,
    dataModel: { time: ['10:00 AM'] },
    components: [
      {
        id: 'root',
        component: 'ChoicePicker',
        displayStyle: 'chips',
        label: 'When should we visit Powell’s Books?',
        options: ['9:30 AM', '10:00 AM', '10:30 AM'].map((value) => ({
          label: value,
          value,
        })),
        value: { '@path': '/time' },
      },
    ],
  },
};

function morning(cafe: string) {
  return {
    root: 'morning',
    elements: {
      morning: {
        type: 'Itinerary',
        props: {
          stops: [
            ['9:00 AM', cafe],
            ['10:00 AM', 'Powell’s Books'],
          ],
        },
      },
    },
  };
}

type Spec = ReturnType<typeof morning>;
export type ViewProps = { runtime: A2uiRuntime } | { spec: Spec };
type ExerciseProps = { host: HTMLElement; View: ComponentType<ViewProps> };

function observe(
  host: HTMLElement,
  event: string,
  state: { time: string[] } | { spec: Spec }
) {
  host.dispatchEvent(
    new CustomEvent('workbench-observe', {
      bubbles: true,
      detail: { state, event },
    })
  );
}

function Picker({ host, View }: ExerciseProps) {
  const [runtime, setRuntime] = useState<A2uiRuntime>();
  useEffect(() => {
    const session = createA2uiRuntime();
    session.apply(visit);
    let previous: string | undefined;
    const report = () => {
      const time = session.model('visit')?.['time'];
      if (!Array.isArray(time) || typeof time[0] !== 'string') return;
      if (time[0] === previous) return;
      const event = previous ? 'update /time' : 'createSurface';
      previous = time[0];
      observe(host, event, { time: [time[0]] });
    };
    const unsubscribe = session.subscribe(report);
    report();
    setRuntime(session);
    return () => {
      unsubscribe();
      session.dispose();
    };
  }, [host]);
  return runtime && <View runtime={runtime} />;
}

function Itinerary({ host, View }: ExerciseProps) {
  const [alternate, setAlternate] = useState(false);
  const original = 'Coffee on Burnside';
  const replacement = 'Case Study Coffee';
  const spec = useMemo(
    () => morning(alternate ? replacement : original),
    [alternate]
  );
  const initial = useRef(true);
  useEffect(() => {
    const event = initial.current ? 'render spec' : 'update first stop';
    observe(host, event, { spec });
    initial.current = false;
  }, [host, spec]);
  return (
    <>
      <div aria-live="polite" aria-atomic="true">
        <View spec={spec} />
      </div>
      <button
        type="button"
        className="change-cafe"
        onClick={() => setAlternate(!alternate)}
      >
        <ArrowLeftRight size={16} aria-hidden="true" />
        Use {alternate ? original : replacement}
      </button>
    </>
  );
}

function Preview({ host }: { host: HTMLElement }) {
  const [example, setExample] = useState(host.dataset.example);
  // registerPreview observes only data-framework.
  useEffect(() => {
    const read = () => setExample(host.dataset.example);
    const observer = new MutationObserver(read);
    observer.observe(host, {
      attributes: true,
      attributeFilter: ['data-example'],
    });
    read();
    return () => observer.disconnect();
  }, [host]);
  const View = host.dataset.framework === 'react' ? ReactView : AngularView;
  return (
    <div className="workbench-exercise">
      <Suspense fallback={null}>
        {example === 'picker' && <Picker host={host} View={View} />}
        {example === 'itinerary' && <Itinerary host={host} View={View} />}
      </Suspense>
    </div>
  );
}

registerPreview('tp-workbench-view', (host) => (
  <Preview key={host.dataset.framework} host={host} />
));
