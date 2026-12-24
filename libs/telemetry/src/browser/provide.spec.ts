// @vitest-environment jsdom
import { describe, test, expect, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideThreadplaneTelemetry } from './provide';
import { ThreadplaneTelemetryService } from './service';
import { THREADPLANE_TELEMETRY_CONFIG } from './tokens';

const posthog = vi.hoisted(() => ({ init: vi.fn(), capture: vi.fn() }));
vi.mock('posthog-js', () => ({ default: posthog }));

describe('provideThreadplaneTelemetry', () => {
  test('returns EnvironmentProviders that bind config + service', () => {
    TestBed.configureTestingModule({
      providers: [provideThreadplaneTelemetry({ enabled: false })],
    });
    expect(TestBed.inject(THREADPLANE_TELEMETRY_CONFIG)).toEqual({ enabled: false });
    expect(TestBed.inject(ThreadplaneTelemetryService)).toBeInstanceOf(ThreadplaneTelemetryService);
  });

  test('captures with unit weight when sampleRate is omitted', async () => {
    TestBed.configureTestingModule({
      providers: [provideThreadplaneTelemetry({ enabled: true, posthogKey: 'phc_x' })],
    });
    await TestBed.inject(ThreadplaneTelemetryService).capture('tplane:browser_provided');
    expect(posthog.init).toHaveBeenCalledWith('phc_x', expect.any(Object));
    expect(posthog.capture).toHaveBeenCalledWith('tplane:browser_provided', { sample_weight: 1 });
  });

  test('posthogHost passes through', () => {
    TestBed.configureTestingModule({
      providers: [provideThreadplaneTelemetry({ enabled: true, posthogKey: 'x', posthogHost: 'https://eu.i.posthog.com' })],
    });
    expect(TestBed.inject(THREADPLANE_TELEMETRY_CONFIG)?.posthogHost).toBe('https://eu.i.posthog.com');
  });

  test('enabled:true without posthogKey still resolves (service no-ops at call time)', () => {
    TestBed.configureTestingModule({
      providers: [provideThreadplaneTelemetry({ enabled: true })],
    });
    expect(TestBed.inject(ThreadplaneTelemetryService)).toBeInstanceOf(ThreadplaneTelemetryService);
  });
});
