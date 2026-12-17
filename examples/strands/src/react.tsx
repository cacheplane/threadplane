import { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { read, subscribe } from './approval';
function Meeting() {
  const view = useSyncExternalStore(subscribe, read);
  return (
    <>
      <p role="status">{view.message}</p>
      {view.actions.map((a) => (
        <button key={a.label} onClick={a.run}>
          {a.label}
        </button>
      ))}
    </>
  );
}
createRoot(document.querySelector('meeting-app')!).render(<Meeting />);
