import { join } from 'node:path';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { publishedDependencies } from '../../../../scripts/react-parity/package-policy.mjs';

// Use the installed CLI layout, but run it from the isolated build workspace.
const nxEntry = createRequire(import.meta.url)('nx/package.json').bin.nx;
export const nxBin = (root) => join(root, 'node_modules/nx', nxEntry);

export function selectedFramework(framework = 'react') {
  if (framework !== 'react' && framework !== 'angular')
    throw new Error('Unsupported framework selection');
  return framework;
}

// The Threadplane projects npm installs with the framework package itself.
export function frameworkDependencies(framework) {
  const manifest = new URL(
    `../../../../libs/${selectedFramework(framework)}/package.json`,
    import.meta.url
  );
  return publishedDependencies(JSON.parse(readFileSync(manifest, 'utf8')));
}

export function validateServeOptions(options) {
  selectedFramework(options?.framework);
  if (options?.configuration !== 'development')
    throw new Error('Serve requires development configuration');
  if (
    !Number.isInteger(options.port) ||
    options.port < 1 ||
    options.port > 65535
  )
    throw new Error('Serve requires a port from 1 to 65535');
  if (typeof options.assistantId !== 'string' || !options.assistantId.trim())
    throw new Error('Serve requires a non-empty assistant identifier');
  return { ...options, assistantId: options.assistantId.trim() };
}

// Shared by launchers and workers; importing this module has no effects.
export function preparationEnvironment(env = process.env) {
  const allowed = [
    'PATH',
    'HOME',
    'USERPROFILE',
    'TMPDIR',
    'TMP',
    'TEMP',
    'SystemRoot',
    'COMSPEC',
    'PATHEXT',
    'LANG',
    'LC_ALL',
    // Playwright writes its transform cache without locks, so a Playwright run
    // started inside another one needs a cache of its own.
    'PWTEST_CACHE_DIR',
  ];
  return {
    ...Object.fromEntries(
      allowed
        .filter((key) => env[key] !== undefined)
        .map((key) => [key, env[key]])
    ),
    CI: 'true',
    NX_DAEMON: 'false',
    // Keep Nx plugin workers in the preparation process group we own.
    NX_ISOLATE_PLUGINS: 'false',
    NX_TUI: 'false',
    NX_LOAD_DOT_ENV_FILES: 'false',
    NX_NO_CLOUD: 'true',
    // Nx's root dotenv loader must not reinstate the parent's proxy credential.
    NATIVE_LANGGRAPH_API_KEY: '',
    npm_config_legacy_peer_deps: 'false',
    NPM_CONFIG_LEGACY_PEER_DEPS: 'false',
  };
}

export function foundationCommands(root, framework) {
  // `@threadplane/angular` holds the chat UI, which uses the telemetry package.
  // Telemetry's `build` assembles what `build:node` and `build:browser` emit,
  // and task dependencies are excluded here, so those run first, in order.
  const targets = [
    'core',
    'a2ui',
    'content',
    ...(selectedFramework(framework) === 'angular'
      ? ['telemetry:build:node', 'telemetry:build:browser', 'telemetry']
      : []),
    ...frameworkDependencies(framework),
    selectedFramework(framework),
  ];
  return targets.map(
    (target) => ({
      command: process.execPath,
      args: [
        nxBin(root),
        target.includes(':') ? 'run' : 'build',
        target,
        // A2UI and Answer UI generate their engines inside this isolated
        // workspace before they build.
        ...(['a2ui', 'answer-ui'].includes(target)
          ? []
          : ['--excludeTaskDependencies']),
        '--skip-nx-cache',
        '--outputStyle=stream',
      ],
      cwd: root,
    })
  );
}
