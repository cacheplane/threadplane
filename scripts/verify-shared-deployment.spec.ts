import { afterEach, describe, expect, it, vi } from 'vitest';
import { verifyGraphs, verifyHealth } from './verify-shared-deployment';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('shared deployment health', () => {
  it('allows a free deployment cold start within a bounded single authenticated GET', async () => {
    vi.stubEnv('LANGSMITH_API_KEY', 'test-health-key');
    let budget = 0;
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((milliseconds) => {
      budget = milliseconds;
      return new AbortController().signal;
    });
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      // A measured 32-second cold start must fit without retrying the request.
      expect(budget).toBeGreaterThan(32000);
      expect(budget).toBeLessThanOrEqual(60000);
      expect(init.headers).toEqual({ 'x-api-key': 'test-health-key' });
      expect(init.redirect).toBe('error');
      expect(init.method ?? 'GET').toBe('GET');
      return new Response('{"ok":true}');
    });
    vi.stubGlobal('fetch', fetchMock);
    await verifyHealth('https://backend.example');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://backend.example/ok');
  });

  it.each([
    [401, '{"detail":"Unauthorized"}', '401'],
    [503, '{"detail":"Unavailable"}', '503'],
    [200, '{"ok":false}', '/ok returned'],
    [200, 'invalid JSON', 'Expected JSON'],
  ])(
    'fails closed without retries for HTTP %s and body %s',
    async (status, body, message) => {
      const fetchMock = vi.fn(async () => new Response(body, { status }));
      vi.stubGlobal('fetch', fetchMock);
      await expect(verifyHealth('https://backend.example')).rejects.toThrow(
        message
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  );

  it('propagates health timeout without replaying a request', async () => {
    const fetchMock = vi.fn(async () => {
      throw new DOMException('Health timeout', 'TimeoutError');
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(verifyHealth('https://backend.example')).rejects.toThrow(
      'Health timeout'
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

function graph(...path: string[]) {
  return {
    nodes: path.map((id) => ({ id })),
    edges: path.slice(1).map((target, i) => ({ source: path[i], target })),
  };
}

describe('shared deployment graph contracts', () => {
  const origin = 'https://backend.example';
  const names = [
    'streaming',
    'deployment-runtime',
    'da-planning',
    'da-filesystem',
    'c-generative-ui',
    'c-a2ui',
    'chat',
    'decisions',
  ];

  it('inspects the deployed graphs without creating threads or running agents', async () => {
    vi.stubEnv('LANGSMITH_API_KEY', 'test-key');
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      expect(init.method ?? 'GET').toBe('GET');
      expect(init.body).toBeUndefined();
      expect(init.headers).toEqual({ 'x-api-key': 'test-key' });
      expect(init.redirect).toBe('error');
      expect(init.signal).toBeInstanceOf(AbortSignal);
      const entry = url.includes('/decisions/')
        ? 'choose_components'
        : url.includes('/c-generative-ui/')
        ? 'prepare_turn'
        : url.includes('/c-a2ui/')
        ? 'route'
        : 'generate';
      const steps =
        entry === 'choose_components' ? [entry, 'generate'] : [entry];
      return Response.json(graph('__start__', ...steps, '__end__'));
    });
    vi.stubGlobal('fetch', fetchMock);
    await verifyGraphs(origin);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(
      names.map((name) => origin + '/assistants/' + name + '/graph')
    );
  });

  it.each([
    null,
    { nodes: [], edges: [] },
    graph('__start__', '__end__'),
    graph('__start__', 'wrong-entry', '__end__'),
    {
      nodes: [{ id: '__start__' }],
      edges: [{ source: '__start__', target: 'generate' }],
    },
  ])('rejects a broken streaming graph %#', async (body) => {
    const fetchMock = vi.fn(async () => Response.json(body));
    vi.stubGlobal('fetch', fetchMock);
    await expect(verifyGraphs(origin, ['streaming'])).rejects.toThrow(
      /streaming/
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects a graph that bypasses the decision or does not forward it', async () => {
    for (const path of [
      ['generate'],
      ['choose_components'],
      ['generate', 'choose_components'],
    ]) {
      vi.stubGlobal('fetch', async () =>
        Response.json(graph('__start__', ...path, '__end__'))
      );
      await expect(verifyGraphs(origin, ['decisions'])).rejects.toThrow(
        /decisions/
      );
    }
  });

  it('does not echo upstream bodies or retry a failed probe', async () => {
    const fetchMock = vi.fn(
      async () => new Response('private response', { status: 429 })
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(verifyGraphs(origin, ['chat'])).rejects.toThrow(
      /^chat: HTTP 429$/
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps network error details out of operator logs', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('private connection details');
    });
    await expect(verifyGraphs(origin, ['chat'])).rejects.toThrow(
      /^chat: request failed$/
    );
  });

  it('requires a real entry edge for middleware graphs', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json(graph('__start__', '__end__'))
    );
    await expect(verifyGraphs(origin, ['da-planning'])).rejects.toThrow(
      /Missing entry/
    );
  });
});
