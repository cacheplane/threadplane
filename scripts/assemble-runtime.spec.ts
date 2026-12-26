import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { writes, restore } = vi.hoisted(() => ({ writes: new Map<string, string>(), restore: vi.fn() }));
vi.mock('./example-build-artifacts', () => ({ restoreExampleBuildArtifacts: restore }));
const originalArgv = process.argv;
afterEach(() => { process.argv = originalArgv; });

vi.mock('child_process', () => ({ execSync: vi.fn(() => 'test-sha\n') }));
vi.mock('fs', () => ({
  cpSync: vi.fn(),
  mkdirSync: vi.fn(),
  rmSync: vi.fn(),
  existsSync: vi.fn(() => true),
  writeFileSync: vi.fn((path: string, data: string) => writes.set(path, data)),
  readFileSync: vi.fn(() => '<html><head></head><body></body></html>'),
}));
vi.mock('@threadplane/cockpit-registry', () => ({
  capabilities: [{ product: 'langgraph', topic: 'chat' }],
  getCockpitFrontends: () => [
    { frontend: 'angular', product: 'langgraph', topic: 'streaming', project: 'cockpit-langgraph-streaming-angular', runtimePath: 'langgraph/streaming', buildOutput: 'dist/cockpit/langgraph/streaming/angular' },
    { frontend: 'react', product: 'langgraph', topic: 'streaming', project: 'cockpit-langgraph-streaming-react', runtimePath: 'langgraph/streaming/react', buildOutput: 'dist/cockpit/langgraph/streaming/react' },
  ],
}));
vi.mock('./generate-runtime-parent-origins', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./generate-runtime-parent-origins')>()),
  GENERATED_RUNTIME_PARENT_ORIGINS_MODULE: 'generated-origins.ts',
  parseRuntimeParentPreviewOrigins: () => [],
  generateRuntimeParentOriginPolicy: () => ({
    compiledChildModule: '',
    childAllowedParentOrigins: [],
    cspFrameAncestors: [],
    deploymentHeaders: { 'X-Policy': 'page' },
    recordingHeaders: { 'X-Policy': 'recording' },
  }),
}));

describe('assembled Vercel function runtimes', () => {
  it('stages registered React assets separately and routes React before Angular', async () => {
    const fs = await import('fs');
    vi.mocked(fs.readFileSync).mockImplementation(path => String(path).endsWith('runtime-parent-origins.json') ? '{}' : '<html><head></head><body></body></html>');
    await import('./assemble-examples.ts');
    expect(vi.mocked(fs.cpSync).mock.calls.some(([src, dest]) => String(src).endsWith('/dist/cockpit/langgraph/streaming/react') && String(dest).endsWith('/deploy/examples/langgraph/streaming/react'))).toBe(true);
    const config = JSON.parse([...writes.entries()].find(([path]) => path.endsWith('/output/config.json'))?.[1] ?? '{}');
    const react = config.routes.findIndex((route: {dest?: string}) => route.dest === '/langgraph/streaming/react/index.html');
    const angular = config.routes.findIndex((route: {dest?: string}) => route.dest === '/$1/$2/index.html');
    expect(react).toBeGreaterThan(-1);
    expect(react).toBeLessThan(angular);
    const headers = config.routes.flatMap((route: {headers?: Record<string, string>}) => route.headers?.['X-Policy'] ?? []);
    expect(headers).toEqual(['recording', 'page']);
    expect(config.routes.some((route: {src?: string; status?: number}) => route.src?.includes('/react') && route.status === 404)).toBe(true);
    // The live website asks for the former name until its own deploy.
    const files = config.routes.findIndex((route: {handle?: string}) => route.handle === 'filesystem');
    const moved = (path: string) => config.routes.slice(0, files)
      .filter((route: {src?: string; status?: number}) => route.status === 308 && new RegExp(route.src ?? '$^').test(path))
      .map((route: {src: string; headers: {Location: string}}) => path.replace(new RegExp(route.src), route.headers.Location));
    expect(moved('/render/intelligent-ui')).toEqual(['/render/answer-ui']);
    expect(moved('/render/intelligent-ui/react/')).toEqual(['/render/answer-ui/react/']);
    expect(moved('/render/intelligent-ui-guide')).toEqual([]);
    expect(moved('/render/answer-ui/')).toEqual([]);
    expect([...writes.keys()].some(path => path.endsWith('/deploy/examples/langgraph/streaming/react/index.html'))).toBe(false);
  });
  it('refuses to stage a page that loads another example', async () => {
    const fs = await import('fs');
    vi.mocked(fs.readFileSync).mockImplementation(path => String(path).endsWith('runtime-parent-origins.json') ? '{}' : '<html><head><base href="/"></head><body><script src="./main.js"></script></body></html>');
    await expect(import('./assemble-examples.ts')).rejects.toThrow('langgraph/streaming/react would load /main.js');
  });
  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    restore.mockReset();
    vi.mocked((await import('fs')).cpSync).mockImplementation(() => undefined);
    writes.clear();
  });

  it.each([false, true])('validates downloaded artifacts before staging (failure=%s)', async failure => {
    const fs = await import('fs');
    vi.mocked(fs.readFileSync).mockImplementation(path => String(path).endsWith('runtime-parent-origins.json') ? '{}' : '<html><head></head><body></body></html>');
    process.argv = [...originalArgv, '--skip-build', '--build-artifacts=output/downloads'];
    if (failure) restore.mockImplementation(() => { throw new Error('invalid artifacts'); });
    else vi.mocked(fs.cpSync).mockImplementation(() => { expect(restore).toHaveBeenCalledOnce(); });
    if (failure) {
      await expect(import('./assemble-examples')).rejects.toThrow('invalid artifacts');
      expect(fs.cpSync).not.toHaveBeenCalled();
      expect(fs.rmSync).not.toHaveBeenCalled();
    } else {
      await import('./assemble-examples');
      expect(restore).toHaveBeenCalledOnce();
      const { execSync } = await import('child_process');
      expect(vi.mocked(execSync).mock.calls.some(([command]) => String(command).includes('nx run-many'))).toBe(false);
    }
  });

  it.each([
    ['examples', 2],
    ['demo', 1],
    ['ag-ui-demo', 1],
  ] as const)(
    'emits supported Node 22 for every %s function',
    async (name, count) => {
      // Execute the actual assembler; only external build/filesystem effects are mocked.
      const fs = await import('fs');
      vi.mocked(fs.readFileSync).mockImplementation((path) =>
        String(path).endsWith('runtime-parent-origins.json')
          ? '{}'
          : '<html><head></head><body></body></html>'
      );
      await import(`./assemble-${name}.ts`);
      const configs = [...writes.entries()].filter(([path]) =>
        path.endsWith('/.vc-config.json')
      );
      expect(configs).toHaveLength(count);
      for (const [, config] of configs) {
        expect(JSON.parse(config)).toEqual({
          runtime: 'nodejs22.x',
          handler: 'index.js',
          launcherType: 'Nodejs',
          shouldAddHelpers: true,
        });
      }
    }
  );
});
