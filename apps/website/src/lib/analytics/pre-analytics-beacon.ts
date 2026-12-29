/**
 * The pre-analytics exit beacon: records visitors who leave before PostHog has
 * initialized.
 *
 * PostHog's core and extensions share the connection with everything else
 * on first load. In an earlier production measurement with Lighthouse mobile
 * and devtools throttling, the SDK finished downloading at ~4.2s and sent its first
 * event — the `$pageview` — at ~4.5s. A visitor on a slow connection who
 * leaves before that is never recorded at all, so every PostHog figure for
 * short mobile visits (bounce rate, session length) is computed only from
 * visitors whose connections were fast enough. This measures that missing
 * cohort.
 *
 * It sends a custom event, deliberately not a `$pageview`: it does not pretend
 * to be posthog-js, so it cannot corrupt web-analytics sessions or bounce rate.
 * No person profile is created and no IP is kept.
 *
 * Wiring: app/layout.tsx inlines {@link preAnalyticsBeaconScript} as the first
 * thing in <body>, so it is armed before any bundle loads and costs no request.
 * instrumentation-client.ts disarms it the moment posthog.init() runs — from
 * then on posthog-js owns the session and flushes its own events on unload —
 * and also when its own gate declines, so the two can never both report.
 */

import { analyticsEvents } from './events';
import { analyticsEnvironment, privacyRequested } from './privacy';

export interface PreAnalyticsBeaconConfig {
  /** NEXT_PUBLIC_POSTHOG_TOKEN. Public by design; it is in every page's JS. */
  readonly token: string;
  /** NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL === 'true'. */
  readonly captureLocal: boolean;
}

/**
 * Resolved through analyticsEvents so tools/posthog/code-taxonomy.spec.ts sees
 * it: that gate finds events by `track(...)` and `analyticsEvents.X`, and would
 * otherwise miss a name that only appears inside a JSON body. The literal in
 * installPreAnalyticsBeacon below is tested equal to this.
 */
export const PRE_ANALYTICS_EVENT = analyticsEvents.marketingPreAnalyticsExit;

/** The window property holding the beacon's `disarm()` handle. */
export const PRE_ANALYTICS_GLOBAL = '__tplanePreAnalytics';

export interface PreAnalyticsBeaconHandle {
  disarm(): void;
}

declare global {
  interface Window {
    __tplanePreAnalytics?: PreAnalyticsBeaconHandle;
  }
}

/**
 * Arms the beacon.
 *
 * MUST be self-contained. It is serialized with Function.prototype.toString
 * and inlined into the HTML, so it may reference nothing outside its own body:
 * no imports, no module constants, no helpers. That is why the event name, the
 * global's name and event payload are written out here. Pass both standalone
 * policy functions explicitly when serializing to keep the SDK and beacon aligned.
 */
export function installPreAnalyticsBeacon(
  config: PreAnalyticsBeaconConfig,
  resolveHost = analyticsEnvironment,
  optedOut = privacyRequested,
): void {
  const w = window as unknown as Record<string, unknown>;
  if (w.__tplanePreAnalytics) return;

  const environment = resolveHost(location.host);
  if (!config.token.trim() || !environment || (environment === 'local' && !config.captureLocal) || optedOut(config.token)) return;

  let armed = true;

  function send(trigger: 'pagehide' | 'hidden') {
    if (!armed) return;
    armed = false;
    removeListeners();
    if (optedOut(config.token)) return;
    const nav = navigator as Navigator & { connection?: { effectiveType?: string } };
    if (typeof nav.sendBeacon !== 'function') return;
    let referrerHost: string | null = null;
    try {
      referrerHost = document.referrer ? new URL(document.referrer).host : null;
    } catch {
      referrerHost = null;
    }
    const distinctId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : 'pre-' + Date.now().toString(36) + Math.random().toString(36).slice(2);
    const body = JSON.stringify({
      api_key: config.token,
      event: 'marketing:pre_analytics_exit',
      distinct_id: distinctId,
      timestamp: new Date().toISOString(),
      properties: {
        $process_person_profile: false,
        $lib: 'tplane-pre-analytics-beacon',
        project: 'threadplane',
        environment,
        schema_version: 2,
        // Milliseconds since navigation start: how long the visitor stayed.
        elapsed_ms: Math.round(performance.now()),
        // 'pagehide' is a definite leave. 'hidden' is how a phone usually
        // leaves (app switch, tab switch), but the visitor may come back.
        trigger: trigger,
        // Pathname only: the query string can carry anything a link put there.
        source_page: location.pathname,
        referrer_host: referrerHost,
        viewport_width: window.innerWidth,
        // Chromium only; null on Safari and Firefox.
        effective_type: (nav.connection && nav.connection.effectiveType) || null,
      },
    });
    try {
      // Same proxy, content type and IP-less capture posthog-js uses for its
      // own unload beacons.
      nav.sendBeacon('/ingest/i/v0/e/?ip=0&beacon=1', new Blob([body], { type: 'application/json' }));
    } catch {
      // Leaving the page must never throw.
    }
  }

  function onPageHide() {
    send('pagehide');
  }
  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') send('hidden');
  }
  function removeListeners() {
    window.removeEventListener('pagehide', onPageHide);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }

  window.addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisibilityChange);
  w.__tplanePreAnalytics = {
    disarm: function () {
      armed = false;
      removeListeners();
    },
  };
}

/**
 * The inline <script> body. `<` is escaped in the embedded config so no value
 * can close the script element early.
 */
export function preAnalyticsBeaconScript(config: PreAnalyticsBeaconConfig): string {
  const safeConfig = JSON.stringify(config).replace(/</g, '\\u003c');
  return `(${installPreAnalyticsBeacon.toString()})(${safeConfig},${analyticsEnvironment.toString()},${privacyRequested.toString()});`;
}
