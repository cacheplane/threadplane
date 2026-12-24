import { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import {
  useAnswer,
  type AnswerSource,
} from '@threadplane/intelligent-ui/react';
import { installRuntimeBridge } from '@threadplane/cockpit-runtime-bridge';
import { NodeView } from '@threadplane-internal/intelligent-ui-demo/react';
import { createPlayback } from '@threadplane-internal/intelligent-ui-cockpit/playback';

const bridge = installRuntimeBridge();
const playback = createPlayback();
// #region preview
function Preview() {
  const [source, setSource] = useState<AnswerSource | null>(null);
  const { frame, input, error, rejection, phase } = useAnswer(
    source,
    playback.options
  );
  useEffect(
    () =>
      playback.connect(
        (next) => setSource(() => next),
        () => bridge.markReady()
      ),
    []
  );
  useEffect(
    () => playback.display({ frame, error, rejection, phase }),
    [frame, error, rejection, phase]
  );
  return (
    frame?.nodes.map((node, i) => (
      <NodeView key={i} node={node} i={i} input={input} />
    )) ?? null
  );
}
// #endregion

const root = createRoot(playback.options.target);
root.render(<Preview />);
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) {
    root.unmount();
    bridge.dispose();
  }
});
