import {
  devices,
  type APIRequestContext,
  type Browser,
  type Request,
} from '@playwright/test';

// Tag only the small remote checks. Vercel can group the exact user agent
// by requestHostname, separating this attempt from concurrent deployments.
export function smokeUserAgent(
  env: Readonly<Record<string, string | undefined>>
) {
  const phase = env['WEBSITE_METRICS_PHASE'];
  const run = env['GITHUB_RUN_ID'];
  const attempt = env['GITHUB_RUN_ATTEMPT'];
  if (
    !phase ||
    !/^(preview|immutable|immutable-embedding|production|platform)$/.test(
      phase
    ) ||
    !run ||
    !/^\d+$/.test(run) ||
    !attempt ||
    !/^\d+$/.test(attempt)
  )
    return undefined;
  return (
    devices['Desktop Chrome'].userAgent +
    ' ThreadplaneCI/' +
    run +
    '.' +
    attempt +
    '.' +
    phase
  );
}

export const requestAnnotation = '_websiteRequests';

const localHost = (url: URL) =>
  ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);

export function websiteRequests(baseURL?: string, local = false) {
  const unexpected = new Set<string>();
  const counts = {
    browser: {} as Record<string, number>,
    api: {} as Record<string, number>,
  };
  const cleanup: (() => void)[] = [];

  function count(kind: keyof typeof counts, value: string, base?: string) {
    if (!URL.canParse(value, base)) return;
    const { protocol, origin } = new URL(value, base);
    if (protocol !== 'https:' && protocol !== 'http:') return;
    counts[kind][origin] = (counts[kind][origin] ?? 0) + 1;
  }

  // Playwright's HTTP verbs delegate to fetch. Count the initial API call,
  // including failures, without inspecting headers, options or response data.
  function watchApi(api: APIRequestContext, base = baseURL) {
    const fetch = api.fetch;
    api.fetch = (input, options) => {
      const url = typeof input === 'string' ? input : input.url();
      count('api', url, base);
      if (local && !localHost(new URL(url, base))) {
        throw new Error(
          'Unexpected external API call in local Website coverage'
        );
      }
      return fetch.call(api, input, options);
    };
    cleanup.push(() => {
      api.fetch = fetch;
    });
  }

  function watchBrowser(browser: Browser) {
    // The default context and manually created ones share this factory.
    // A listener on the context also sees popups and child frames.
    const create = browser.newContext;
    browser.newContext = async (options) => {
      const context = await create.call(browser, options);
      const listener = (request: Request) => {
        count('browser', request.url());
        if (!local) return;
        const url = new URL(request.url());
        if (!/^https?:$/.test(url.protocol) || localHost(url)) return;
        // Chromium blocks external DNS in local suites. These two tests
        // inspect the iframe element itself, without needing its remote body.
        if (
          url.href === 'https://demo.threadplane.ai/hero' ||
          url.href === 'https://runtime.test/ready'
        )
          return;
        if (
          request.isNavigationRequest() ||
          ['fetch', 'xhr'].includes(request.resourceType())
        )
          unexpected.add(url.origin);
      };
      context.on('request', listener);
      cleanup.push(() => context.off('request', listener));
      watchApi(context.request, options?.baseURL);
      return context;
    };
    cleanup.push(() => {
      browser.newContext = create;
    });
  }

  return {
    counts,
    watchApi,
    watchBrowser,
    unexpected,
    stop() {
      for (const dispose of cleanup.reverse()) dispose();
      cleanup.length = 0;
    },
  };
}
