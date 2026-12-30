import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { createFakeAgentSession } from '@threadplane/core/testing';
import {
  Chat,
  ChatPopup,
  ChatSidebar,
  ChatSidenav,
  ChatSidenavScrim,
  ChatSidenavSections,
} from '@threadplane/react/chat';
import {
  type LayoutMode,
  trips,
  tripSession,
  mountItinerary,
} from './layout-data';

const narrow = window.matchMedia('(max-width: 640px)');

function Panel({
  sidebar,
  initial,
  tripId,
  children,
}: {
  sidebar: boolean;
  initial: boolean;
  tripId: string;
  children: ReactNode;
}) {
  const itinerary = useCallback(
    (host: HTMLDivElement | null) => {
      if (host) mountItinerary(host, tripId);
    },
    [tripId]
  );
  const [open, setOpen] = useState(!initial || (sidebar && !narrow.matches));
  const panel = {
    title: 'Trip planner',
    open,
    onOpenChange: setOpen,
    children,
  };
  const page = <div className="layout-itinerary" ref={itinerary} />;
  return sidebar ? (
    <ChatSidebar {...panel} pushContent pageContent={page} />
  ) : (
    <>
      {page}
      <ChatPopup {...panel} />
    </>
  );
}

function Navigation({
  rows,
  active,
  select,
}: {
  rows: typeof trips;
  active: string | null;
  select: (id: string | null) => void;
}) {
  const [drawer, setDrawer] = useState(narrow.matches);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'expanded' | 'collapsed'>('expanded');
  useEffect(() => {
    const resize = () => {
      setDrawer(narrow.matches);
      setOpen(false);
    };
    narrow.addEventListener('change', resize);
    return () => narrow.removeEventListener('change', resize);
  }, []);

  function choose(id: string | null) {
    select(id);
    setOpen(false);
  }

  return (
    <>
      <ChatSidenavScrim
        open={drawer && open}
        onDismiss={() => setOpen(false)}
      />
      <ChatSidenav
        mode={drawer ? 'drawer' : mode}
        onModeChange={setMode}
        open={open}
        onOpenChange={setOpen}
        launcherLabel="Trips"
      >
        <ChatSidenavSections
          threads={rows}
          activeThreadId={active}
          onThreadSelect={choose}
          onNewChat={() => choose(null)}
        />
      </ChatSidenav>
    </>
  );
}

function Planner({ mode, initial }: { mode: LayoutMode; initial: boolean }) {
  const [saved, setSaved] = useState(() =>
    trips.map((trip) => ({
      ...trip,
      session: createFakeAgentSession(tripSession(trip.id)).session,
    }))
  );
  const [active, setActive] = useState(saved[0]);
  const draft = !saved.includes(active);

  function select(id: string | null) {
    if (draft) void active.session.dispose();
    const selected = saved.find((trip) => trip.id === id);
    if (selected) return setActive(selected);

    const index = saved.length + 1;
    const session = createFakeAgentSession(tripSession(null)).session;
    const trip = { id: `trip-${index}`, title: `Trip ${index}`, session };
    // Add a row only after the first message, as a server-issued ID would.
    const unsubscribe = session.subscribe(() => {
      if (!session.getSnapshot().messages.length) return;
      unsubscribe();
      setSaved((rows) => [trip, ...rows]);
    });
    setActive(trip);
  }

  if (mode === 'popup' || mode === 'sidebar') {
    return (
      <Panel
        key={mode}
        sidebar={mode === 'sidebar'}
        initial={initial}
        tripId={active.id}
      >
        <Chat session={active.session} />
      </Panel>
    );
  }
  const chat = (
    <div className="layout-conversation">
      <Chat
        key={active.id}
        header={<strong>{draft ? 'New trip' : active.title}</strong>}
        session={active.session}
      />
    </div>
  );
  return mode === 'embedded' ? (
    chat
  ) : (
    <div className="layout-threads">
      <Navigation
        rows={saved}
        active={draft ? null : active.id}
        select={select}
      />
      {chat}
    </div>
  );
}

export async function mount(
  host: HTMLElement,
  initial: LayoutMode
): Promise<(mode: LayoutMode) => void> {
  const root = createRoot(host);
  function render(mode: LayoutMode, first = false) {
    flushSync(() => root.render(<Planner mode={mode} initial={first} />));
  }
  render(initial, true);
  return render;
}
