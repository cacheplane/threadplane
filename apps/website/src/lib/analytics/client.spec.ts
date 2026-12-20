// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const posthog = vi.hoisted(() => ({
  __loaded: true,
  capture: vi.fn(),
  init: vi.fn(),
}));
vi.mock('posthog-js/dist/module.slim', () => ({ default: posthog }));
const captureSpy = posthog.capture;

import { trackCtaClick, trackStageProgress } from './client';
import { startPostHog } from './posthog';

beforeAll(() => startPostHog('dummy-token', {}));

beforeEach(() => {
  posthog.__loaded = true;
  captureSpy.mockClear();
});

describe('analytics client', () => {
  it('delivers early actions once in order with the page where they occurred', async () => {
    vi.resetModules();
    const { startPostHog, rememberPendingPage } = await import('./posthog');
    const { trackStageProgress } = await import('./client');
    const original = location.href;
    try {
      history.replaceState(null, '', '/docs');
      trackStageProgress('enter');
      const ready = startPostHog('dummy-token', {
        capture_pageview: 'history_change',
      });
      rememberPendingPage();
      trackStageProgress('beat', 'approve');
      history.replaceState(null, '', '/docs?mode=code');
      rememberPendingPage();
      history.replaceState(null, '', '/pricing');
      rememberPendingPage();
      history.replaceState(null, '', '/chat');
      rememberPendingPage();
      trackStageProgress('complete');
      expect(captureSpy).not.toHaveBeenCalled();
      await ready;
      // The SDK owns the /chat pageview. Neither repeated effects nor
      // query-only changes should add another pageview for /docs.
      expect(
        captureSpy.mock.calls.map(([event, props]) => [
          event,
          props.$pathname,
          props.source_page,
        ])
      ).toEqual([
        ['$pageview', '/docs', undefined],
        ['marketing:stage_progress', '/docs', '/docs'],
        ['$pageview', '/pricing', undefined],
        ['marketing:stage_progress', '/chat', '/chat'],
      ]);
      expect(captureSpy.mock.calls[0][2].timestamp).toBeInstanceOf(Date);
    } finally {
      history.replaceState(null, '', original);
    }
  });

  it('continues delivering queued actions after a capture fails', async () => {
    vi.resetModules();
    const { startPostHog } = await import('./posthog');
    const { trackStageProgress } = await import('./client');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      captureSpy.mockImplementationOnce(() => {
        throw new Error('capture failed');
      });
      const ready = startPostHog('dummy-token', {});
      trackStageProgress('enter');
      trackStageProgress('complete');
      await ready;
      expect(error).toHaveBeenCalledOnce();
      expect(captureSpy).toHaveBeenCalledTimes(2);
      expect(captureSpy.mock.calls[1][1].stage_event).toBe('complete');
    } finally {
      error.mockRestore();
    }
  });

  it('skips capture when the site has not initialized PostHog', () => {
    posthog.__loaded = false;
    trackCtaClick({ cta_id: 'hero_install', surface: 'home' });
    expect(captureSpy).not.toHaveBeenCalled();
  });

  it('trackCtaClick captures marketing:cta_click with the source page', () => {
    trackCtaClick({ cta_id: 'hero_install', surface: 'home' });
    expect(captureSpy).toHaveBeenCalledWith(
      'marketing:cta_click',
      expect.objectContaining({ cta_id: 'hero_install', surface: 'home' })
    );
    expect(captureSpy.mock.calls[0][1]).toHaveProperty('source_page');
  });

  it('trackStageProgress captures marketing:stage_progress with the milestone and beat', () => {
    trackStageProgress('beat', 'approve');
    expect(captureSpy).toHaveBeenCalledWith(
      'marketing:stage_progress',
      expect.objectContaining({
        surface: 'home_stage',
        stage_event: 'beat',
        beat: 'approve',
      })
    );
  });

  it('trackStageProgress omits the beat key when there is no beat', () => {
    trackStageProgress('enter');
    const props = captureSpy.mock.calls[0][1];
    expect(props.stage_event).toBe('enter');
    expect('beat' in props).toBe(false);
  });
});
