import { createSession, type Session } from '@threadplane/ag-ui';

// `headers` is read once, when the session is created. A token that expires
// during a long conversation belongs in `fetch`, which runs for every request.
export function createAuthorizedSession(
  url: string,
  currentToken: () => Promise<string>
): Session {
  return createSession({
    url,
    fetch: async (input, init) => {
      const headers = new Headers(init?.headers);
      headers.set('authorization', `Bearer ${await currentToken()}`);
      return fetch(input, { ...init, headers });
    },
  });
}
