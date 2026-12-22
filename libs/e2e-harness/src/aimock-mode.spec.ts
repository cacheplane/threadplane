import { describe, it, expect, afterEach, vi } from 'vitest';
import { backendModelEnv, decisionModelEnv, resolveAimockLaunch } from './aimock-mode';

describe('resolveAimockLaunch', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    vi.restoreAllMocks();
  });

  it('unrecognized AIMOCK_MODE warns once and falls back to replay', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    process.env['AIMOCK_MODE'] = 'Record'; // case-sensitive: not 'record'
    process.env['OPENAI_API_KEY'] = 'sk-real';
    const launch = resolveAimockLaunch('/repo/x/fixtures');
    expect(launch.startOptions).toEqual({ mode: 'replay', fixturePath: '/repo/x/fixtures' });
    expect(launch.openaiApiKey).toBe('test-not-used');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('Record');
    expect(warn.mock.calls[0][0]).toContain('replay');
  });

  it('recognized modes do not warn', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    process.env['AIMOCK_MODE'] = 'replay';
    resolveAimockLaunch('/repo/x/fixtures');
    delete process.env['AIMOCK_MODE'];
    resolveAimockLaunch('/repo/x/fixtures');
    expect(warn).not.toHaveBeenCalled();
  });

  it('defaults to replay against the fixtures dir with a placeholder key', () => {
    delete process.env['AIMOCK_MODE'];
    const launch = resolveAimockLaunch('/repo/cockpit/x/angular/e2e/fixtures');
    expect(launch.startOptions).toEqual({ mode: 'replay', fixturePath: '/repo/cockpit/x/angular/e2e/fixtures' });
    expect(launch.openaiApiKey).toBe('test-not-used');
  });

  it('record mode reads AIMOCK_RECORD_DIR and passes the real key through', () => {
    process.env['AIMOCK_MODE'] = 'record';
    process.env['AIMOCK_RECORD_DIR'] = '/tmp/recordings';
    process.env['OPENAI_API_KEY'] = 'sk-real';
    const launch = resolveAimockLaunch('/repo/cockpit/x/angular/e2e/fixtures');
    expect(launch.startOptions).toEqual({ mode: 'record', recordDir: '/tmp/recordings' });
    expect(launch.openaiApiKey).toBe('sk-real');
  });

  it('record mode defaults recordDir next to the fixtures dir', () => {
    process.env['AIMOCK_MODE'] = 'record';
    delete process.env['AIMOCK_RECORD_DIR'];
    process.env['OPENAI_API_KEY'] = 'sk-real';
    const launch = resolveAimockLaunch('/repo/cockpit/x/angular/e2e/fixtures');
    expect(launch.startOptions).toEqual({ mode: 'record', recordDir: '/repo/cockpit/x/angular/e2e/.aimock-recordings' });
  });

  it('record mode without OPENAI_API_KEY throws', () => {
    process.env['AIMOCK_MODE'] = 'record';
    delete process.env['OPENAI_API_KEY'];
    expect(() => resolveAimockLaunch('/repo/x/fixtures')).toThrow('OPENAI_API_KEY');
  });

  it('replay uses a placeholder System One key', () => {
    delete process.env['AIMOCK_MODE'];
    process.env['TYPESAFE_API_KEY'] = 'ts-real';
    expect(resolveAimockLaunch('/repo/x/fixtures').typesafeApiKey).toBe('test-not-used');
  });

  it('record mode passes the caller System One key through, or leaves it unset', () => {
    process.env['AIMOCK_MODE'] = 'record';
    process.env['OPENAI_API_KEY'] = 'sk-real';
    process.env['TYPESAFE_API_KEY'] = 'ts-real';
    expect(resolveAimockLaunch('/repo/x/fixtures').typesafeApiKey).toBe('ts-real');
    delete process.env['TYPESAFE_API_KEY'];
    expect(resolveAimockLaunch('/repo/x/fixtures').typesafeApiKey).toBeUndefined();
  });
});

describe('backendModelEnv', () => {
  const aimock = { url: 'http://127.0.0.1:4010', baseUrl: 'http://127.0.0.1:4010/v1' };

  it('points both model clients at aimock in replay, overriding a caller key', () => {
    const env = backendModelEnv(
      aimock,
      { openaiApiKey: 'test-not-used', typesafeApiKey: 'test-not-used' },
      { PATH: '/bin', TYPESAFE_API_KEY: 'ts-real' },
    );
    expect(env).toEqual({
      PATH: '/bin',
      OPENAI_BASE_URL: 'http://127.0.0.1:4010/v1',
      OPENAI_API_KEY: 'test-not-used',
      TYPESAFE_BASE_URL: 'http://127.0.0.1:4010',
      TYPESAFE_API_KEY: 'test-not-used',
    });
  });

  it('passes the caller System One key through in record mode', () => {
    const env = backendModelEnv(
      aimock,
      { openaiApiKey: 'sk-real', typesafeApiKey: 'ts-real' },
      { TYPESAFE_API_KEY: 'ts-real' },
    );
    expect(env['TYPESAFE_API_KEY']).toBe('ts-real');
    expect(env['TYPESAFE_BASE_URL']).toBe('http://127.0.0.1:4010');
  });

  it('leaves TYPESAFE_API_KEY unset when record mode has none', () => {
    const env = backendModelEnv(aimock, { openaiApiKey: 'sk-real', typesafeApiKey: undefined }, { PATH: '/bin' });
    expect('TYPESAFE_API_KEY' in env).toBe(false);
    expect(env['TYPESAFE_BASE_URL']).toBe('http://127.0.0.1:4010');
  });
});

describe('decisionModelEnv', () => {
  const aimock = { url: 'http://127.0.0.1:4010' };

  it('holds only the decision model settings', () => {
    expect(decisionModelEnv(aimock, { typesafeApiKey: 'test-not-used' })).toEqual({
      TYPESAFE_BASE_URL: 'http://127.0.0.1:4010',
      TYPESAFE_API_KEY: 'test-not-used',
    });
  });

  it('has no key entry when record mode has none, so a spread adds nothing for it', () => {
    const env = { ...decisionModelEnv(aimock, { typesafeApiKey: undefined }) };
    expect(env).toEqual({ TYPESAFE_BASE_URL: 'http://127.0.0.1:4010' });
  });
});
