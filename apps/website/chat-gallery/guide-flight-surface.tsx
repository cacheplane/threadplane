import { basicCatalogId } from '@threadplane/a2ui';
import {
  createA2uiSurfaces,
  type A2uiSurfaces,
  type A2uiSurfaceSnapshot,
} from '@threadplane/content/a2ui';
import { A2uiSurface } from '@threadplane/react/a2ui';
import {
  lazy,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ComponentType,
} from 'react';

interface Selection {
  framework: 'angular' | 'react';
  guide: string;
  variant: string;
}

const seats = { '@path': '/seats' };
const slider = {
  id: 'seats',
  component: 'Slider',
  label: 'Seats',
  value: seats,
  min: 1,
  max: 6,
  steps: 5,
};
const review = [
  {
    id: 'review',
    component: 'Button',
    child: 'label',
    variant: 'primary',
    action: { event: { name: 'reviewSeats', context: { seats } } },
  },
  { id: 'label', component: 'Text', text: 'Review seats' },
];
const gate = {
  id: 'gate',
  component: 'Text',
  text: { '@call': 'formatString', args: { value: 'Gate ${/gate}' } },
};

function createBooking(showGate: boolean) {
  return {
    version: '1.0',
    createSurface: {
      surfaceId: 'booking',
      catalogId: basicCatalogId,
      dataModel: showGate ? { seats: 2, gate: 'B4' } : { seats: 2 },
      components: [
        {
          id: 'root',
          component: 'Column',
          children: showGate ? ['gate', 'seats'] : ['seats', 'review'],
        },
        slider,
        ...(showGate ? [gate] : review),
      ],
    },
  };
}

export interface SurfaceProps {
  surface: A2uiSurfaceSnapshot;
  store: A2uiSurfaces;
  variant: string;
}

const AngularBooking = lazy(async () => {
  const { createA2uiSurfaceStore, AngularSurface } = await import(
    './guide-flight-surface-angular'
  );
  return {
    default: (props: Selection) => (
      <Booking
        {...props}
        create={createA2uiSurfaceStore}
        Surface={AngularSurface}
      />
    ),
  };
});

function ReactSurface({ surface, store, variant }: SurfaceProps) {
  if (variant === 'live')
    return (
      <A2uiSurface runtime={store.runtime} surfaceId={surface.surfaceId} />
    );
  if (variant === 'snapshot') return <A2uiSurface surface={surface} />;
  return <A2uiSurface surface={surface} surfaces={store} />;
}

function Booking({
  framework,
  guide,
  variant,
  create = createA2uiSurfaces,
  Surface = ReactSurface,
}: Selection & {
  create?: typeof createA2uiSurfaces;
  Surface?: ComponentType<SurfaceProps>;
}) {
  const showGate = guide === 'surface-store';
  const [action, setAction] = useState('');
  const [store] = useState(() => {
    const session = create({
      send(frame) {
        if ('action' in frame) {
          const { name, context } = frame.action;
          setAction(name + ' ' + JSON.stringify(context));
        }
      },
    });
    session.apply(createBooking(showGate));
    return session;
  });
  useLayoutEffect(() => () => store.dispose(), [store]);
  const [surface] = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot
  ).surfaces;
  const nextGate = surface?.dataModel['gate'] === 'B4' ? 'C8' : 'B4';
  function changeGate() {
    store.apply({
      version: '1.0',
      updateDataModel: { surfaceId: 'booking', path: '/gate', value: nextGate },
    });
  }
  function toggleForm() {
    store.apply(
      surface
        ? { version: '1.0', deleteSurface: { surfaceId: 'booking' } }
        : createBooking(true)
    );
  }
  const receipt = variant === 'snapshot' || showGate;
  return (
    <div className={'native ' + framework + ' flight-booking'}>
      <div className="flight-ticket">
        <div className="flight-route">
          <strong>SFO → PDX</strong>
          <span>AS 204</span>
        </div>
        <div className="flight-controls">
          {surface ? (
            <Surface
              key={variant}
              store={store}
              surface={surface}
              variant={variant}
            />
          ) : (
            <p>Booking form removed</p>
          )}
          {variant === 'update' && (
            <button type="button" onClick={changeGate}>
              Move to gate {nextGate}
            </button>
          )}
          {variant === 'delete' && (
            <button type="button" onClick={toggleForm}>
              {surface ? 'Remove form' : 'Restore form'}
            </button>
          )}
        </div>
      </div>
      <output aria-live="polite">
        <span>
          {showGate ? 'Data model' : receipt ? 'Saved snapshot' : 'Last action'}
        </span>
        {receipt
          ? surface
            ? JSON.stringify(surface.dataModel)
            : 'No live surface'
          : action || 'No action sent'}
      </output>
    </div>
  );
}

export default function FlightSurface(props: Selection) {
  // Keep the live booking when switching to a detached view of its last edit.
  const key = props.guide === 'surface-store' ? props.variant : props.guide;
  const Preview = props.framework === 'angular' ? AngularBooking : Booking;
  return <Preview key={key} {...props} />;
}
