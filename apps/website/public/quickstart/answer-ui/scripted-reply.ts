import type { FakeAgentSession } from '@threadplane/core/testing';

export function replyFrom(path: string) {
  return async (_input: unknown, fake: FakeAgentSession) => {
    const stops = fake.stopCount;
    const stopped = () => fake.disposed || fake.stopCount !== stops;
    const reply = fake.stream();
    try {
      const response = await fetch(path);
      if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
        throw new Error('Missing reply');
      }
      const text = await response.text();
      for (const line of text.split(/(?<=\n)/)) {
        if (stopped()) break;
        reply.append(line);
        await new Promise(resolve => setTimeout(resolve, 45));
      }
    } catch {
      if (!stopped()) reply.append('Check that ' + path + ' is available.');
    }
    if (!fake.disposed) reply.complete(stopped() ? 'aborted' : 'success');
  };
}
