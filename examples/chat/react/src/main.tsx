import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@threadplane/react/chat/styles.css';
import '@threadplane/react/a2ui/styles.css';
import './styles.css';
import { App } from './app';
import { createGenerativeUi } from './generative-ui';
import { readGenUiMode, writeGenUiMode } from './preference';
import { createDemoSession } from './session';
import { createShell } from './shell';
import { readThreadId, writeThreadId } from './thread-url';

const element = document.getElementById('root');
if (!element) throw new Error('Application root is missing');

const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();

// The dev server and the hosted example both serve the LangGraph API under
// /api on the page's own origin.
const apiUrl = new URL('/api', window.location.origin).href;

// One shell and one `generativeUi` for the life of the page, created outside
// React. Rendering never creates a session or starts a run.
const shell = createShell({
  open: (context) => createDemoSession({ apiUrl, ...context }),
  threadId: readThreadId(window.location),
  mode: readGenUiMode(storage),
  onThreadChange: (threadId) =>
    writeThreadId(window.history, window.location, threadId),
  onModeChange: (mode) => writeGenUiMode(storage, mode),
});
const generativeUi = createGenerativeUi(shell);

const root = createRoot(element);
root.render(
  <StrictMode>
    <App shell={shell} generativeUi={generativeUi} />
  </StrictMode>
);
window.addEventListener(
  'pagehide',
  (event) => {
    if (event.persisted) return;
    root.unmount();
    shell.dispose();
  },
  { once: true }
);
