import { useState, useSyncExternalStore } from 'react';
import {
  Chat,
  Select,
  type MessageGenerativeUi,
} from '@threadplane/react/chat';
import { GEN_UI_OPTIONS, isGenUiMode } from './preference';
import { GENUI_TOOL_NAMES } from './generative-ui';
import type { Shell } from './shell';

/** The next-turn preference, in the composer beside Send. */
function GenUiPreference({ shell }: { readonly shell: Shell }) {
  const { mode } = useSyncExternalStore(shell.subscribe, shell.getSnapshot);
  const [open, setOpen] = useState(false);
  return (
    <span role="group" aria-label="Generative UI format">
      <Select
        label="Gen UI"
        options={GEN_UI_OPTIONS}
        value={mode}
        open={open}
        onOpenChange={setOpen}
        onValueChange={(next) => {
          if (isGenUiMode(next)) shell.setMode(next);
        }}
      />
    </span>
  );
}

/**
 * Stock `<Chat>` and nothing else: no `renderMessage`, no custom rows. The
 * shell owns the session, so mounting, remounting and Strict Mode's second
 * mount create nothing and send nothing.
 */
export function App({
  shell,
  generativeUi,
}: {
  readonly shell: Shell;
  readonly generativeUi: MessageGenerativeUi;
}) {
  const { session } = useSyncExternalStore(shell.subscribe, shell.getSnapshot);
  return (
    <Chat
      className="shell"
      session={session}
      generativeUi={generativeUi}
      genuiToolNames={GENUI_TOOL_NAMES}
      label="Message"
      placeholder="Ask for a form, a dashboard or a calculator…"
      welcome={{ title: 'What would you like to see?' }}
      runStatus
      messageActions
      header={
        <div className="shell__header">
          <h1>Threadplane chat · React</h1>
          <button type="button" onClick={() => shell.newConversation()}>
            New conversation
          </button>
        </div>
      }
      inputTrailing={<GenUiPreference shell={shell} />}
    />
  );
}
