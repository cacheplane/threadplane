import type { HttpAgentConfig } from '@ag-ui/client';
import type { AnswerUiReceiver, Message } from '@threadplane/core';
import { ɵcreateAnswerUiControls } from '@threadplane/core/tools';
import type { Observation } from './session-observation.js';
import type { SessionRequestType } from './session-instruments.js';

/** Keep the payload local to a single admitted HTTP send. */
export function answerUiHttp(
  receiver: AnswerUiReceiver | undefined,
  fetcher: HttpAgentConfig['fetch']
) {
  const owner = ɵcreateAnswerUiControls(receiver);
  if (!owner) return undefined;
  const send = fetcher ?? globalThis.fetch.bind(globalThis);
  const fetch: NonNullable<HttpAgentConfig['fetch']> = (url, init) =>
    send(url, { ...init, redirect: 'error' });
  return {
    ...owner,
    fetch,
    capture(
      previous: Observation,
      next: Observation,
      messages: readonly Message[],
      kind: SessionRequestType
    ) {
      if (kind !== 'submit' && kind !== 'regenerate' && kind !== 'edit')
        return undefined;
      const user = next.transcript.at(-1);
      if (
        user?.role !== 'user' ||
        (kind === 'submit' &&
          next.transcript.length !== previous.transcript.length + 1)
      )
        return undefined;
      let prefix = messages;
      let target: string | undefined;
      if (kind !== 'submit') {
        const dropped = previous.transcript[next.transcript.length - 1];
        if (dropped?.role !== 'user') return undefined;
        target = dropped.id;
        const at = messages.findIndex(
          (m) => m.role === 'user' && m.id === target
        );
        if (at < 0) return undefined;
        prefix = messages.slice(0, at);
      }
      const state = next.state;
      const mode =
        state && typeof state === 'object' && 'gen_ui_mode' in state
          ? state['gen_ui_mode']
          : undefined;
      return owner.admit(
        prefix,
        user.id,
        target,
        mode === undefined
          ? undefined
          : typeof mode === 'string'
          ? mode
          : 'markdown'
      );
    },
  };
}
