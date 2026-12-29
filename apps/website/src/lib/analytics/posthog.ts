import type { PostHog, PostHogConfig } from 'posthog-js/dist/module.slim';
import type { AnalyticsEventName, AnalyticsProperties } from './events';
import type {} from './pre-analytics-beacon';

interface EarlyEvent {
  event: AnalyticsEventName | '$pageview';
  properties: AnalyticsProperties;
  timestamp: Date;
}

// Only opted-in pages buffer events. Cap memory if the download stalls.
const MAX_PENDING = 50;
let client: PostHog | undefined;
let pending: EarlyEvent[] | undefined;
let latestView: EarlyEvent | undefined;

function deliver(
  event: EarlyEvent['event'],
  properties: AnalyticsProperties,
  timestamp?: Date
) {
  if (!client?.__loaded) return;
  try {
    if (timestamp) client.capture(event, properties, { timestamp });
    else client.capture(event, properties);
  } catch (err) {
    console.error('[posthog] client capture failed:', err);
  }
}

// The SDK starts observing history at init. Remember visible pages visited
// before then, including the landing page if a reader follows a link quickly.
export function rememberPendingPage() {
  if (!pending || document.visibilityState !== 'visible') return;
  if (latestView?.properties.$pathname === location.pathname) return;
  latestView = {
    event: '$pageview',
    properties: {
      $pathname: location.pathname,
      $current_url: location.origin + location.pathname,
      title: document.title,
    },
    timestamp: new Date(),
  };
  if (pending.length < MAX_PENDING) pending.push(latestView);
}

export function capture(
  event: AnalyticsEventName,
  properties: AnalyticsProperties
) {
  if (!pending) return deliver(event, properties);
  if (pending.length >= MAX_PENDING) return;
  pending.push({
    event,
    properties: {
      ...properties,
      $pathname: location.pathname,
      $current_url: location.origin + location.pathname,
    },
    timestamp: new Date(),
  });
}

export async function startPostHog(
  token: string,
  options: Partial<PostHogConfig>
) {
  pending = [];
  if (options.capture_pageview === 'history_change') rememberPendingPage();
  try {
    // Separate imports let the browser evaluate the core and extensions in
    // different tasks without a download waterfall. AllExtensions matches
    // the standard SDK, including history tracking and Web Vitals.
    const [{ default: posthog }, { AllExtensions }] = await Promise.all([
      import('posthog-js/dist/module.slim'),
      import('posthog-js/dist/extension-bundles'),
    ]);
    // Keep synchronous initialization out of the last module's task.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    posthog.init(token, { ...options, extensionClasses: AllExtensions });
    if (!posthog.__loaded) return;
    client = posthog;
    window.__tplanePreAnalytics?.disarm();
    for (const item of pending) {
      // PostHog captures the current page itself when it initializes.
      if (item === latestView && item.properties.$pathname === location.pathname)
        continue;
      deliver(item.event, item.properties, item.timestamp);
    }
  } catch (err) {
    // The inline exit beacon still covers visits if analytics is unavailable.
    console.error('[posthog] initialization failed:', err);
  } finally {
    pending = undefined;
    latestView = undefined;
  }
}
