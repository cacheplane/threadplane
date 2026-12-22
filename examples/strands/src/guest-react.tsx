import { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { A2uiV1Surface } from '@threadplane/react/a2ui/v1';
import '@threadplane/react/a2ui/styles.css';
import { read, subscribe } from './guest';
function Guest() {
  const { message, form, button, decline } = useSyncExternalStore(
    subscribe,
    read
  );
  return (
    <>
      <p role="status">{message}</p>
      {form && <A2uiV1Surface {...form} />}
      {button && <button onClick={button.run}>{button.label}</button>}
      {decline && <button onClick={decline}>Decline</button>}
    </>
  );
}
createRoot(document.querySelector('guest-app')!).render(<Guest />);
