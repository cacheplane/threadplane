import {
  completeDelivery,
  staticDelivery,
  streamingDelivery,
  type AgentSession,
  type AgentSnapshot,
  type CompleteOutcome,
  type Message,
} from '@threadplane/core';

export function createEchoSession(delay = 3000): AgentSession {
  let snapshot: AgentSnapshot = Object.freeze({
    status: 'idle',
    messages: Object.freeze([]),
    toolCalls: Object.freeze([]),
  });
  const listeners = new Set<() => void>();
  let stop: (() => void) | undefined;
  let disposed = false;
  let turn = 0;

  function publish(status: 'running' | 'idle', messages: Message[]) {
    if (disposed) return;
    snapshot = Object.freeze({
      ...snapshot,
      status,
      messages: Object.freeze(messages),
    });
    for (const notify of [...listeners]) {
      if (listeners.has(notify)) notify();
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(notify) {
      const listener = () => notify();
      if (!disposed) listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async submit(input, options) {
      const signal = options?.signal;
      if (disposed || stop || signal?.aborted) return 'aborted';
      if (typeof input !== 'string' && input.blocks !== undefined) {
        throw new Error('This adapter accepts text only.');
      }

      const text = typeof input === 'string' ? input : input.message;
      const id = `user-${++turn}`;
      const reply = `reply-${turn}`;
      const user: Message = Object.freeze({
        id,
        role: 'user',
        content: text,
        delivery: staticDelivery(id),
      });
      const pending: Message = Object.freeze({
        id: reply,
        role: 'assistant',
        content: '',
        delivery: streamingDelivery(reply),
      });
      const history = [...snapshot.messages, user];

      return new Promise<CompleteOutcome>((resolve) => {
        function finish(outcome: 'success' | 'aborted') {
          if (stop !== cancel) return;
          clearTimeout(timer);
          signal?.removeEventListener('abort', cancel);
          stop = undefined;
          const answer = Object.freeze({
            ...pending,
            content: outcome === 'success' ? `You said “${text}”` : '',
            delivery: completeDelivery(reply, outcome),
          });
          publish('idle', [...history, answer]);
          resolve(outcome);
        }

        const cancel = () => finish('aborted');
        const timer = setTimeout(() => finish('success'), delay);
        stop = cancel;
        signal?.addEventListener('abort', cancel);
        publish('running', [...history, pending]);
      });
    },
    async stop() {
      stop?.();
    },
    async dispose() {
      disposed = true;
      listeners.clear();
      stop?.();
    },
  };
}
