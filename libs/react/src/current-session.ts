// The session a provider's stable object stands for now. Kept outside that
// object, which shows a consumer nothing but the session's own members.
const hosts = new WeakMap<object, () => object | undefined>();

/** @internal Tells which session `facade` stands for. */
export function standsFor(
  facade: object,
  current: () => object | undefined
): void {
  hosts.set(facade, current);
}

/** @internal The session behind a provider's object, or `session` itself. */
export function currentSession(session: object): object {
  return hosts.get(session)?.() ?? session;
}
