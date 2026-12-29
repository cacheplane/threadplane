import { afterEach, describe, expect, it, vi } from 'vitest';

// posthog-js is mocked to keep it out of jsdom on plain import, and to give
// the "init was called with..." tests something to spy on.
const mockSdk = vi.hoisted(() => ({
  default: { init: vi.fn(), capture: vi.fn(), __loaded: true },
}));
vi.mock('posthog-js/dist/module.slim', () => mockSdk);

import { POSTHOG_INIT_OPTIONS } from './instrumentation-client';

describe('website posthog init options', () => {
  /**
   * See the $is_bounce formula and rationale in the JSDoc above
   * POSTHOG_INIT_OPTIONS in instrumentation-client.ts. This asserts the whole
   * options object, not per-property, so a changed, removed, OR added key
   * fails the suite. See
   * docs/superpowers/specs/2026-09-18-posthog-instrumentation-fix-design.md
   */
  it('states the exact PostHog init options', () => {
    expect(POSTHOG_INIT_OPTIONS).toEqual({
      api_host: '/ingest',
      ui_host: 'https://us.posthog.com',
      defaults: '2026-01-30',
      capture_pageview: 'history_change',
      capture_pageleave: 'if_capture_pageview',
      autocapture: true,
      capture_performance: { web_vitals: true },
      person_profiles: 'identified_only',
      respect_dnt: true,
      advanced_disable_flags: true,
      disable_session_recording: true,
      mask_all_element_attributes: true,
      mask_all_text: true,
      mask_personal_data_properties: true,
      disable_capture_url_hashes: true,
      before_send: expect.any(Function),
      __preview_deferred_init_extensions: true,
      disable_surveys: true,
    });
  });

  // Named for the same reason as the capture_pageview case below: the project's
  // remote `surveys: false` does not stop posthog-js downloading surveys.js,
  // so dropping this flag silently restores a 33.5KB fetch on every page.
  it('keeps the surveys bundle from loading at all', () => {
    expect(POSTHOG_INIT_OPTIONS.disable_surveys).toBe(true);
  });

  // Redundant with the toEqual above, deliberately: this IS the bug this fix
  // exists for, and a named failure here is far more legible than an object
  // diff. Do not "simplify" this away.
  it('captures a pageview on every history change, not just on document load', () => {
    // posthog-js gates its History API monitor on an exact string compare:
    //   get isEnabled(){return "history_change" === config.capture_pageview}
    // `true` is truthy but does NOT start the monitor. Assert the literal.
    expect(POSTHOG_INIT_OPTIONS.capture_pageview).toBe('history_change');
  });
});

describe('website posthog init call', () => {
  const originalLocation = window.location;

  afterEach(() => {
    vi.unstubAllGlobals();
    delete window.__tplanePreAnalytics;
    vi.doMock('posthog-js/dist/module.slim', () => mockSdk);
    vi.doUnmock('posthog-js/dist/extension-bundles');
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: true,
      configurable: true,
    });
  });

  it.each([
    ['preview.vercel.app', {}],
    ['threadplane.ai', { doNotTrack: '1' }],
    ['www.threadplane.ai', { globalPrivacyControl: true }],
  ] as const)('declines ineligible hosts and privacy signals on %s even with local capture', async (host, nav) => {
    Object.defineProperty(window, 'location', { value: { host }, configurable: true });
    vi.stubGlobal('navigator', nav);
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', 'dummy');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL', 'true');
    vi.resetModules();
    const disarm = vi.fn();
    window.__tplanePreAnalytics = { disarm };
    await import('./instrumentation-client');
    expect(disarm).toHaveBeenCalledOnce();
  });

  it.each(['localStorage', 'cookie', 'site cookie'])('skips SDK startup after an opt-out in %s', async (store) => {
    const key = store === 'site cookie' ? 'site_analytics_opt_out' : '__ph_opt_in_out_dummy';
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', 'dummy');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL', 'true');
    if (store === 'site cookie') document.cookie = key + '=1; path=/';
    else if (store === 'cookie') document.cookie = key + '=0; path=/';
    else vi.stubGlobal('localStorage', { getItem: (name: string) => name === key ? '0' : null });
    vi.resetModules();
    const disarm = vi.fn();
    window.__tplanePreAnalytics = { disarm };
    mockSdk.default.init.mockClear();
    try {
      await import('./instrumentation-client');
      expect(disarm).toHaveBeenCalledOnce();
      expect(mockSdk.default.init).not.toHaveBeenCalled();
    } finally {
      document.cookie = key + '=; Max-Age=0; path=/';
    }
  });

  it('calls posthog.init with the exported options', async () => {
    // shouldCaptureAnalytics needs both a token AND a capture-local opt-in:
    // jsdom's host is localhost, which the guard otherwise rejects.
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', 'dummy-token');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL', 'true');
    vi.resetModules();

    const { AllExtensions } = await import('posthog-js/dist/extension-bundles');
    const initMock = mockSdk.default.init;
    initMock.mockClear();

    const { POSTHOG_INIT_OPTIONS: reloadedOptions } = await import('./instrumentation-client');

    await vi.waitFor(() =>
      expect(initMock).toHaveBeenCalledWith('dummy-token', {
        ...reloadedOptions,
        extensionClasses: AllExtensions,
      })
    );
  });

  it('disarms the pre-analytics beacon once PostHog has initialized', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', 'dummy-token');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL', 'true');
    vi.resetModules();
    const disarm = vi.fn();
    window.__tplanePreAnalytics = { disarm };
    const initMock = mockSdk.default.init;
    initMock.mockClear();

    await import('./instrumentation-client');

    await vi.waitFor(() => expect(initMock).toHaveBeenCalled());
    expect(disarm).toHaveBeenCalledTimes(1);
    // After init, not before: until then only the beacon can see a leave.
    expect(disarm.mock.invocationCallOrder[0]).toBeGreaterThan(initMock.mock.invocationCallOrder[0]);
  });

  it('keeps the exit beacon armed if the SDK cannot initialize', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', 'dummy-token');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL', 'true');
    vi.resetModules();
    const disarm = vi.fn();
    window.__tplanePreAnalytics = { disarm };
    const posthog = mockSdk.default;
    posthog.init.mockImplementationOnce(() => {
      throw new Error('SDK unavailable');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await import('./instrumentation-client');
    await vi.waitFor(() => expect(error).toHaveBeenCalled());
    expect(disarm).not.toHaveBeenCalled();
    const { trackStageProgress } = await import('./src/lib/analytics/client');
    trackStageProgress('enter');
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it('disarms the pre-analytics beacon when PostHog is not going to run at all', async () => {
    // No token: the gate declines, PostHog never initializes here, so the
    // beacon must not report for it either.
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', '');
    vi.resetModules();
    const disarm = vi.fn();
    window.__tplanePreAnalytics = { disarm };
    const initMock = mockSdk.default.init;
    initMock.mockClear();

    await import('./instrumentation-client');

    expect(initMock).not.toHaveBeenCalled();
    expect(disarm).toHaveBeenCalledTimes(1);
  });

  it('does not download the SDK on localhost without opt-in', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', 'dummy-token');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL', 'false');
    vi.resetModules();
    const loadCore = vi.fn(() => mockSdk);
    const loadExtensions = vi.fn(() => ({ AllExtensions: {} }));
    vi.doMock('posthog-js/dist/module.slim', loadCore);
    vi.doMock('posthog-js/dist/extension-bundles', loadExtensions);
    await import('./instrumentation-client');
    await vi.dynamicImportSettled();
    expect(loadCore).not.toHaveBeenCalled();
    expect(loadExtensions).not.toHaveBeenCalled();
  });

  it('starts both downloads in parallel and waits for both before init', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', 'dummy-token');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL', 'true');
    vi.resetModules();
    let release!: () => void;
    const downloading = new Promise<void>((resolve) => {
      release = resolve;
    });
    const loadCore = vi.fn(() => downloading.then(() => mockSdk));
    const loadExtensions = vi.fn(() =>
      downloading.then(() => ({ AllExtensions: {} }))
    );
    vi.doMock('posthog-js/dist/module.slim', loadCore);
    vi.doMock('posthog-js/dist/extension-bundles', loadExtensions);
    mockSdk.default.init.mockClear();
    try {
      await import('./instrumentation-client');
      await vi.waitFor(() => {
        expect(loadCore).toHaveBeenCalledOnce();
        expect(loadExtensions).toHaveBeenCalledOnce();
      });
      expect(mockSdk.default.init).not.toHaveBeenCalled();
    } finally {
      release();
    }
    await vi.waitFor(() => expect(mockSdk.default.init).toHaveBeenCalledOnce());
  });

  it('keeps the exit beacon armed when the extensions fail to load', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', 'dummy-token');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL', 'true');
    vi.resetModules();
    const disarm = vi.fn();
    window.__tplanePreAnalytics = { disarm };
    mockSdk.default.init.mockClear();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.doMock('posthog-js/dist/extension-bundles', () => {
      throw new Error('Extensions blocked');
    });
    await import('./instrumentation-client');
    await vi.waitFor(() => expect(error).toHaveBeenCalled());
    expect(mockSdk.default.init).not.toHaveBeenCalled();
    expect(disarm).not.toHaveBeenCalled();
  });

  it('calls posthog.init on a production host, with no capture-local opt-in', async () => {
    // This exercises the OTHER branch of shouldCaptureAnalytics: a real
    // deployed host, no NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL at all. A guard
    // rewritten to require captureLocal unconditionally (killing production
    // capture while still passing the localhost-opt-in test above) fails here.
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', 'dummy-token');
    Object.defineProperty(window, 'location', {
      value: { ...window.location, host: 'threadplane.ai', hostname: 'threadplane.ai' },
      writable: true,
      configurable: true,
    });
    vi.resetModules();

    const { AllExtensions } = await import('posthog-js/dist/extension-bundles');
    const initMock = mockSdk.default.init;
    initMock.mockClear();

    const { POSTHOG_INIT_OPTIONS: reloadedOptions } = await import('./instrumentation-client');

    await vi.waitFor(() =>
      expect(initMock).toHaveBeenCalledWith('dummy-token', {
        ...reloadedOptions,
        extensionClasses: AllExtensions,
      })
    );
  });
});
