import {
  lazy,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createA2uiSurfaces } from '@threadplane/content/a2ui';
import { A2uiSurface } from '@threadplane/react/a2ui';
import { GuestForm } from '../public/quickstart/a2ui/GuestForm';
import {
  getByPointer,
  inspectA2uiMessage,
  type A2uiActionMessage,
} from '@threadplane/a2ui';
import { examples } from './guide-a2ui-data';

const AngularBooking = lazy(() => import('./guide-a2ui-angular'));
const AngularSurface = lazy(async () => ({
  default: (await import('./guide-flight-surface-angular')).AngularSurface,
}));

type Framework = 'angular' | 'react';

interface Selection {
  framework: Framework;
  guide: string;
  variant: string;
}

function SurfaceExample({ framework, guide, variant }: Selection) {
  const { steps, paths } = examples[guide];
  const [action, setAction] = useState<A2uiActionMessage['action']>();
  const [store] = useState(() => {
    const session = createA2uiSurfaces({
      send(frame) {
        if ('action' in frame) setAction(frame.action);
      },
    });
    session.apply(Object.values(steps)[0]);
    return session;
  });
  useLayoutEffect(() => () => store.dispose(), [store]);

  const count = Object.keys(steps).indexOf(variant) + 1;
  const applied = useRef(1);
  useLayoutEffect(() => {
    // Keep local edits when advancing. Rewind by replaying the original frames.
    if (count < applied.current) {
      const [{ surfaceId }] = store.getSnapshot().surfaces;
      store.apply({ version: '1.0', deleteSurface: { surfaceId } });
      applied.current = 0;
    }
    const frames = Object.values(steps);
    while (applied.current < count) {
      store.apply(frames[applied.current]);
      applied.current++;
    }
    setAction(undefined);
  }, [store, steps, count]);

  const [surface] = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot
  ).surfaces;
  if (!surface) return null;
  const findings =
    guide === 'parser-resolver-guards'
      ? inspectA2uiMessage(Object.values(steps).slice(0, count))
      : undefined;

  return (
    <>
      {framework === 'angular' ? (
        <AngularSurface surface={surface} store={store} variant="live" />
      ) : (
        <A2uiSurface runtime={store.runtime} surfaceId={surface.surfaceId} />
      )}
      {findings ? (
        <output data-warning={!!findings.length}>
          {findings.length
            ? findings.map(({ code, fix }) => (
                <div key={code}>
                  <strong>{code}</strong>
                  <div>{fix}</div>
                </div>
              ))
            : 'No findings'}
        </output>
      ) : (
        <output>
          {paths?.map((path) => {
            const value = getByPointer(surface.dataModel, path);
            return (
              <span key={path}>
                {path}{' '}
                <b data-on={value === true}>
                  {value === '' ? '—' : String(value)}
                </b>
              </span>
            );
          })}
          {action && (
            <span>
              {action.name}{' '}
              <b data-on="true">{JSON.stringify(action.context)}</b>
            </span>
          )}
        </output>
      )}
    </>
  );
}

export default function A2uiStarter(props: Selection) {
  const { framework, guide, variant } = props;
  const Form = framework === 'angular' ? AngularBooking : GuestForm;
  return (
    <div className={'native a2ui-starter ' + framework}>
      <div className="a2ui-starter-card">
        <strong>
          {guide === 'quickstart' ? 'Guest details' : examples[guide].title}
        </strong>
        {guide === 'quickstart' ? (
          <Form key={variant} initial={variant === 'prefilled' ? 'Ada' : ''} />
        ) : (
          <SurfaceExample key={guide} {...props} />
        )}
      </div>
    </div>
  );
}
