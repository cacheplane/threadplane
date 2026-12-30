import { test as base } from '@playwright/test';
import { requestAnnotation, websiteRequests } from './website-requests';

export * from '@playwright/test';

// Keep the original case names discoverable after sharing a navigation.
// The CI reporter checks that each declared step ran on the passing attempt.
export function covers(...titles: string[]) {
  return {
    annotation: titles.map((description) => ({ type: 'covers', description })),
  };
}

const measured = base.extend<{
  websiteMetrics: ReturnType<typeof websiteRequests>;
}>({
  websiteMetrics: [
    async ({ browser, baseURL }, use, info) => {
      const local = /^local-|^(?:built|bfcache|public-copy)$/.test(
        process.env['WEBSITE_METRICS_PHASE'] ?? ''
      );
      const metrics = websiteRequests(baseURL, local);
      metrics.watchBrowser(browser);
      try {
        await use(metrics);
      } finally {
        metrics.stop();
        info.annotations.push({
          type: requestAnnotation,
          description: JSON.stringify(metrics.counts),
        });
      }
      if (metrics.unexpected.size)
        throw new Error(
          'Unexpected external navigation or API call: ' +
            [...metrics.unexpected].join(', ')
        );
    },
    { auto: true },
  ],
  request: async ({ request, websiteMetrics }, use) => {
    websiteMetrics.watchApi(request);
    await use(request);
  },
});

export const test: typeof base = process.env['WEBSITE_METRICS_PHASE']
  ? measured
  : base;
