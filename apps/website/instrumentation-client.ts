// Evaluate the renderer in Next's instrumentation phase. The beforeInteractive
// script in the root layout gives the browser a task boundary before Next
// initializes the router and hydrates with this same module.
import 'react-dom/client';
import type { PostHogConfig } from 'posthog-js/dist/module.slim';
import { shouldCaptureAnalytics } from '@threadplane/telemetry/browser';
import { startPostHog } from './src/lib/analytics/posthog';

const token = process.env.NEXT_PUBLIC_POSTHOG_TOKEN;
const captureLocal = process.env.NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL === 'true';
const browserHost = typeof window === 'undefined' ? undefined : window.location.host;

/**
 * Every option is stated, including ones that match a posthog-js default.
 *
 * PostHog decides a bounce with
 *   NOT (page_screen_count >= 2 OR has_autocapture OR session_duration >= 10s)
 * and for a long time only the third branch worked here: `capture_pageview: true`
 * stopped the History API monitor from starting, so soft navigations emitted no
 * $pageview, and the project's `autocapture_opt_out` killed the middle branch.
 *
 * `defaults` is a version pin whose meaning changes when it is bumped. Writing
 * the values it implies down next to it turns the next bump into a decision
 * instead of a silent behaviour change. `instrumentation-client.spec.ts` asserts
 * this whole object with `toEqual`, separately asserts `posthog.init` is
 * actually called with it on both the local-opt-in and production paths
 * through `shouldCaptureAnalytics`, so a changed, removed, or added key, or a
 * guard that only works locally, fails the suite.
 *
 * Two of these are also project-level settings in the PostHog UI, with opposite
 * precedence — see docs/growth/README.md.
 */
export const POSTHOG_INIT_OPTIONS = {
  api_host: '/ingest',
  ui_host: 'https://us.posthog.com',
  defaults: '2026-01-30',
  capture_pageview: 'history_change',
  capture_pageleave: 'if_capture_pageview',
  autocapture: true,
  capture_performance: { web_vitals: true },
  person_profiles: 'always',
  // Keep persistence and event capture synchronous. Let the SDK start its
  // extensions in the next task so they don't block input during init.
  __preview_deferred_init_extensions: true,
  /*
   * The site runs no surveys, and the project's remote config already says
   * `surveys: false` — but that does NOT stop the 33.5KB `surveys.js` download.
   * posthog-js loads the extension once the remote value has ARRIVED, whatever
   * it is (`if (!isUndefined(remoteSurveys) || advanced_enable_surveys)`), then
   * does nothing with it. Only this client flag is checked before that load, so
   * the project setting alone can never prevent it. Measured on production with
   * mobile throttling, the bundle arrived at ~4.9s on every page.
   */
  disable_surveys: true,
} satisfies Partial<PostHogConfig>;

if (typeof window !== 'undefined') {
  if (token && shouldCaptureAnalytics({ token, captureLocal, host: browserHost })) {
    void startPostHog(token, POSTHOG_INIT_OPTIONS);
  } else {
    window.__tplanePreAnalytics?.disarm();
  }
}
