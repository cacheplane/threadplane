import type { Session } from '@threadplane/ag-ui';

// `headers` is read once, when the session is created. A token that expires
// during a long conversation belongs in `fetch`, which runs for every request.
export async function createAuthorizedSession(
  url: string,
  currentToken: () => Promise<string>
): Promise<Session> {
  const { createSession } = await import('@threadplane/ag-ui');
  return createSession({
    url,
    fetch: async (input, init) => {
      const headers = new Headers(init?.headers);
      headers.set('authorization', `Bearer ${await currentToken()}`);
      return fetch(input, { ...init, headers });
    },
  });
}
