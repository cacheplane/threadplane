import { createSession } from '@threadplane/ag-ui';
export function startSession(url: string) {
  const key = 'scheduler:' + location.pathname;
  const threadId = sessionStorage.getItem(key) ?? crypto.randomUUID();
  sessionStorage.setItem(key, threadId);
  const session = createSession({
    url,
    threadId,
    persistence: {
      namespace: 'scheduler',
      store: {
        async load(k) {
          return JSON.parse(sessionStorage.getItem(k) ?? 'null');
        },
        async compareAndSwap(k, revision, next) {
          const current = JSON.parse(sessionStorage.getItem(k) ?? 'null');
          if ((current?.revision ?? null) !== revision) return false;
          sessionStorage.setItem(k, JSON.stringify(next));
          return true;
        },
      },
    },
  });

  return { session, threadId, key };
}
