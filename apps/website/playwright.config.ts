import { smokeUserAgent } from './e2e/fixtures/website-requests';
import { defineConfig, devices } from '@playwright/test';
import { resolve } from 'node:path';
import { RUNTIME_BYPASS_STORAGE_STATE } from './e2e/runtime-bypass-setup';

type WebsitePlaywrightEnvironment = Readonly<
  Record<string, string | undefined>
>;

const oneOrMore = (files: string[]) =>
  files.length === 0 ? undefined : files.length === 1 ? files[0] : files;

export const createWebsitePlaywrightConfig = (
  environment: WebsitePlaywrightEnvironment = process.env
) => {
  const localHost = '127.0.0.1';
  const localPort = environment['WEBSITE_E2E_PORT'] ?? '4308';
  const localURL = `http://${localHost}:${localPort}`;
  const runtimeURL = 'http://localhost:4300';
  const productionSmoke = environment['PRODUCTION_SMOKE'] === 'true';
  const bfcacheRuntimeTest = environment['CUSTOM_RUNTIME_BFCACHE'] === 'true';
  // The public-copy gate must read what a visitor receives, and `next dev`
  // serves a different bundle than production. This mode serves the already
  // completed Nx production build instead.
  const productionMode = environment['WEBSITE_E2E_MODE'] === 'production';
  const baseURL = environment['BASE_URL'] ?? localURL;
  const shouldStartLocalServer = !productionSmoke && !environment['BASE_URL'];
  const reuseExistingServer =
    environment['PLAYWRIGHT_REUSE_EXISTING_SERVER'] === 'true';

  // A PR preview embeds its runtime from a second protected Vercel project.
  // extraHTTPHeaders is global, so that origin needs its own bypass, seeded
  // once as a cookie by e2e/runtime-bypass-setup.ts. Both variables must be
  // present; the deploy job and local runs set neither.
  const runtimeBypass = Boolean(
    environment['RUNTIME_BYPASS_ORIGIN'] &&
      environment['VERCEL_EXAMPLES_AUTOMATION_BYPASS_SECRET']
  );

  // The public-copy gate crawls every sitemap route. Against a prebuilt
  // production server that is seconds; against `next dev` each route compiles
  // on demand, which is far too slow to belong in the ordinary suite. It runs
  // in production mode only, where its answers are the ones that matter.
  const modeIgnores: readonly string[] = productionSmoke
    ? ['**/public-copy.spec.ts']
    : productionMode
    ? [
        '**/platform-production-smoke.spec.ts',
        '**/custom-runtime-bfcache.spec.ts',
      ]
    : bfcacheRuntimeTest
    ? ['**/platform-production-smoke.spec.ts', '**/public-copy.spec.ts']
    : [
        '**/platform-production-smoke.spec.ts',
        '**/custom-runtime-bfcache.spec.ts',
        '**/public-copy.spec.ts',
      ];
  // The custom-target specs drive the fixture runtime on 127.0.0.1:4399 and
  // the local example apps, which exist only because this config starts them.
  // A run against a deployed BASE_URL, including the
  // production smoke, starts nothing, so every case would dial a fixture that
  // is not there and fail with ECONNREFUSED after the site already promoted.
  const fixtureDrivenSpecs: readonly string[] = [
    '**/custom-runtime-targets.spec.ts',
    '**/custom-runtime-bfcache.spec.ts',
  ];
  const testIgnore = shouldStartLocalServer
    ? [...modeIgnores]
    : [...new Set([...modeIgnores, ...fixtureDrivenSpecs])];
  if (!shouldStartLocalServer || productionMode) testIgnore.push('**/react-ag-ui-a2ui-preview.spec.ts');

  testIgnore.push('**/deployed-smoke.spec.ts');

  // Keep the browser cache active. Routing every request through a
  // Playwright handler would disable caching and alter the bundle tests.
  const networkArgs = shouldStartLocalServer && environment['WEBSITE_METRICS_PHASE']
    ? ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1, EXCLUDE [::1]']
    : [];
  const config = defineConfig({
    reporter: environment['WEBSITE_METRICS_PHASE']
      ? [['list'], ['./e2e/reporters/website-cost.ts']]
      : undefined,
    forbidOnly: Boolean(environment['CI']),
    testDir: './e2e',
    globalTimeout: shouldStartLocalServer && !productionMode && !bfcacheRuntimeTest
      ? 30 * 60 * 1000
      : undefined,
    testMatch: productionSmoke
      ? '**/platform-production-smoke.spec.ts'
      : bfcacheRuntimeTest
      ? '**/custom-runtime-bfcache.spec.ts'
      : undefined,
    testIgnore,
    globalSetup: oneOrMore([
      ...(runtimeBypass
        ? [resolve(__dirname, 'e2e', 'runtime-bypass-setup.ts')]
        : []),
      // `next dev` compiles routes on first request; compile the shared docs
      // route once before parallel workers race for it.
      ...(shouldStartLocalServer && !productionMode && !bfcacheRuntimeTest
        ? [resolve(__dirname, 'e2e', 'dev-warmup-setup.ts')]
        : []),
    ]),
    fullyParallel: true,
    // Match the cockpit configs: 2 retries on CI to absorb transient Next.js
    // dev-server startup flake; 0 locally for fast feedback.
    retries: environment['CI'] ? 2 : 0,
    use: {
      baseURL,
      // Vercel deployment protection answers 302 -> vercel.com/sso-api for every
      // path on a preview, so a browser-driven check lands on an SSO page and
      // times out. When CI supplies the project's automation bypass, send it so
      // the preview is reachable. Every URL this suite touches is a first-party
      // Threadplane origin. Unset locally and in production runs.
      ...(!productionSmoke && environment['VERCEL_AUTOMATION_BYPASS_SECRET']
        ? {
            extraHTTPHeaders: {
              'x-vercel-protection-bypass':
                environment['VERCEL_AUTOMATION_BYPASS_SECRET'],
              // extraHTTPHeaders is global, so with a runtime bypass in play
              // this header would also reach the examples origin, asking it
              // to set a cookie for a secret that belongs to the Website
              // project. The bypass header alone still authorizes every
              // Website request; only skip the cookie request when a
              // runtime bypass is active.
              ...(runtimeBypass
                ? {}
                : { 'x-vercel-set-bypass-cookie': 'true' }),
            },
          }
        : {}),
      // Custom-target coverage carries an obvious fixture key. Keep browser
      // artifacts disabled so request headers and page state are never retained.
      trace: 'off',
      video: 'off',
      ...(runtimeBypass ? { storageState: RUNTIME_BYPASS_STORAGE_STATE } : {}),
    },
    // Declare chromium as the only browser project. This suppresses the
    // misleading "missing system dependencies" warning for webkit/firefox.
    projects: [
      {
        name: 'chromium',
        use: {
          ...devices['Desktop Chrome'],
          ...(productionSmoke && smokeUserAgent(environment) ? { userAgent: smokeUserAgent(environment) } : {}),
          ...(networkArgs.length ? { launchOptions: { args: networkArgs } } : {}),
          ...(bfcacheRuntimeTest
            ? {
                launchOptions: {
                  channel: 'chromium',
                  ignoreDefaultArgs: ['--disable-back-forward-cache'],
                  args: ['--enable-features=BackForwardCache', ...networkArgs],
                },
              }
            : {}),
        },
      },
    ],
    webServer: shouldStartLocalServer
      ? [
          {
            command: productionMode
              ? // `nx serve --configuration=production` runs with the dist
                // directory as its cwd, and dist carries no `content/`. Routes
                // that read MDX at request time — /blog among them — then serve
                // an empty list, so the gate would pass against a page no
                // visitor sees. Link the content in before serving.
                // Serving only starts the finished build, so skip the target's
                // prerequisites instead of rebuilding every gallery for it.
                `NEXT_PUBLIC_COCKPIT_RUNTIME_BASE_URL='' npx nx build website --configuration=production --skip-nx-cache && ln -sfn ../../../apps/website/content dist/apps/website/content && npx nx serve website --configuration=production --port=${localPort} --excludeTaskDependencies --skip-nx-cache`
              : bfcacheRuntimeTest
              ? `NEXT_PUBLIC_COCKPIT_RUNTIME_BASE_URL='' npx nx build website --configuration=production --skip-nx-cache && npx nx serve website --configuration=production --port=${localPort} --excludeTaskDependencies --skip-nx-cache`
              : `NEXT_PUBLIC_COCKPIT_RUNTIME_BASE_URL='' npx next dev apps/website --hostname ${localHost} --port ${localPort}`,
            cwd: '../..',
            url: localURL,
            reuseExistingServer,
            // Server pages read the growth form policy while rendering, so the
            // local server carries the switch the deployed environment sets.
            env: { GROWTH_FORM_POLICY: 'growth_v1' },
            // Production startup includes an uncached build of the site and
            // galleries. Keep the shorter budgets for server-only startup.
            timeout: productionMode
              ? 10 * 60_000
              : bfcacheRuntimeTest
              ? 180_000
              : 60_000,
          },
          {
            command: bfcacheRuntimeTest
              ? 'npx nx build cockpit-langgraph-streaming-angular --configuration=cockpit --skip-nx-cache && npx http-server dist/cockpit/langgraph/streaming/angular -p 4300 -c-1'
              : 'npx nx run cockpit-langgraph-streaming-angular:serve:cockpit --port 4300',
            cwd: '../..',
            url: runtimeURL,
            reuseExistingServer,
          },
          ...(!productionMode && !bfcacheRuntimeTest ? [{
            // Render-only preview: its aimock + AG-UI server never boot.
            command: 'node scripts/react-cockpit/serve.mjs ag-ui-a2ui --backend',
            cwd: '../..', url: 'http://127.0.0.1:4647',
            reuseExistingServer: false, timeout: 180_000,
            gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 15000 },
          }] : []),
          ...(!bfcacheRuntimeTest
            ? [
                {
                  command:
                    'npx nx run cockpit-ag-ui-streaming-angular:serve:cockpit --port 4321',
                  cwd: '../..',
                  url: 'http://localhost:4321',
                  reuseExistingServer,
                },
                {
                  command:
                    'npx nx run cockpit-ag-ui-interrupts-angular:serve:cockpit --port 4320',
                  cwd: '../..',
                  url: 'http://localhost:4320',
                  reuseExistingServer,
                },
                {
                  command: 'npx nx run cockpit-ag-ui-tool-views-angular:serve:cockpit --port 4322',
                  cwd: '../..',
                  url: 'http://localhost:4322',
                  reuseExistingServer,
                },
                {
                  command: 'npx nx run cockpit-ag-ui-client-tools-angular:serve:cockpit --port 4325',
                  cwd: '../..',
                  url: 'http://localhost:4325',
                  reuseExistingServer,
                },
                {
                  command: 'npx nx run cockpit-ag-ui-json-render-angular:serve:cockpit --port 4323',
                  cwd: '../..',
                  url: 'http://localhost:4323',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'npx nx run cockpit-ag-ui-subagents-angular:serve:cockpit --port 4326',
                  cwd: '../..',
                  url: 'http://localhost:4326',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command:
                    'npx nx run cockpit-chat-threads-angular:serve:cockpit --port 4506',
                  cwd: '../..',
                  url: 'http://localhost:4506',
                  reuseExistingServer,
                },
                {
                  command: 'npx nx run cockpit-chat-messages-angular:serve:cockpit --port 4501',
                  cwd: '../..',
                  url: 'http://localhost:4501',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'npx nx run cockpit-render-computed-functions-angular:serve:cockpit --port 4406',
                  cwd: '../..',
                  url: 'http://localhost:4406',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'npx nx run cockpit-render-answer-ui-angular:serve:cockpit --port 4407',
                  cwd: '../..',
                  url: 'http://localhost:4407',
                  reuseExistingServer,
                  timeout: 180_000,
                },
              ]
            : []),
          {
            command:
              'npx tsx apps/website/e2e/fixtures/custom-runtime-server.ts',
            cwd: '../..',
            url: 'http://127.0.0.1:4399/health',
            reuseExistingServer,
          },
          ...(!bfcacheRuntimeTest
            ? [
                {
                  command:
                    // website:e2e builds every installed React example first,
                    // outside the server-readiness budget. Direct local
                    // Playwright runs require those build outputs too.
                    'node scripts/react-cockpit/serve.mjs streaming --backend',
                  // Previews whose specs drive the backend wait on /__ready:
                  // its aimock + `langgraph dev` boot during startup, not
                  // mid-run beside other workers' page renders. Previews only
                  // rendered (no API traffic) never boot a backend.
                  cwd: '../..',
                  url: 'http://127.0.0.1:4600/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command:
                    'node scripts/react-cockpit/serve.mjs interrupts --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4601/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command:
                    'node scripts/react-cockpit/serve.mjs memory --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4602/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command:
                    'node scripts/react-cockpit/serve.mjs client-tools --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4603/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command:
                    'node scripts/react-cockpit/serve.mjs persistence --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4604/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command:
                    'node scripts/react-cockpit/serve.mjs durable-execution --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4605/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command:
                    'node scripts/react-cockpit/serve.mjs subgraphs --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4606/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command:
                    'node scripts/react-cockpit/serve.mjs time-travel --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4607/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command:
                    'node scripts/react-cockpit/serve.mjs deployment-runtime --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4608/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command:
                    'node scripts/react-cockpit/serve.mjs decisions --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4633/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs ag-ui-streaming --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4609/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs ag-ui-interrupts --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4610/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs ag-ui-tool-views --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4611/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs ag-ui-client-tools --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4640/__ready',
                  reuseExistingServer: false,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs runtimes-mastra --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4641/__ready',
                  reuseExistingServer: false,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs runtimes-microsoft-agent-framework --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4642/__ready',
                  reuseExistingServer: false,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs runtimes-aws-strands --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4643/__ready',
                  reuseExistingServer: false,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs ag-ui-json-render --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4612/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs ag-ui-subagents --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4613/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs render-spec-rendering',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4614',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs render-state-management',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4615',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs render-repeat-loops',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4616',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs render-registry',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4617',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs render-element-rendering',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4618',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs render-computed-functions',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4619',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs render-answer-ui',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4650',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'npx nx run cockpit-chat-messages-python:smoke && node scripts/react-cockpit/serve.mjs chat-messages',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4620',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs chat-theming --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4644/__ready',
                  reuseExistingServer: false,
                  gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 5000 },
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs chat-debug --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4645/__ready',
                  reuseExistingServer: false,
                  gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 5000 },
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs chat-a2ui --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4646',
                  reuseExistingServer: false,
                  gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 5000 },
                  timeout: 180_000,
                },
                {
                  command: 'npx nx run cockpit-chat-input-python:smoke && node scripts/react-cockpit/serve.mjs chat-input',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4621',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'npx nx run cockpit-chat-interrupts-python:smoke && node scripts/react-cockpit/serve.mjs chat-interrupts',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4622',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'npx nx run cockpit-chat-tool-calls-python:smoke && node scripts/react-cockpit/serve.mjs chat-tool-calls',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4623',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs deep-agents-planning --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4628/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs deep-agents-filesystem --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4629',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs deep-agents-subagents --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4630/__ready',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs deep-agents-skills --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4631',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs deep-agents-memory --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4632',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'node scripts/react-cockpit/serve.mjs chat-generative-ui --backend',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4627',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'npx nx run cockpit-chat-timeline-python:smoke && node scripts/react-cockpit/serve.mjs chat-timeline',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4626',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'npx nx run cockpit-chat-threads-python:smoke && node scripts/react-cockpit/serve.mjs chat-threads',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4625',
                  reuseExistingServer,
                  timeout: 180_000,
                },
                {
                  command: 'npx nx run cockpit-chat-subagents-python:smoke && node scripts/react-cockpit/serve.mjs chat-subagents',
                  cwd: '../..',
                  url: 'http://127.0.0.1:4624',
                  reuseExistingServer,
                  timeout: 180_000,
                },
              ]
            : []),
        ]
      : undefined,
  });
  if (environment['WEBSITE_E2E_REACT_TOPIC'] === 'render-answer-ui') {
    config.testMatch = '**/react-answer-ui-preview.spec.ts';
    if (Array.isArray(config.webServer)) {
      config.webServer = config.webServer.filter(server =>
        [localURL, 'http://localhost:4407', 'http://127.0.0.1:4650'].includes(server.url ?? '')
      );
    }
  }
  if (environment['WEBSITE_E2E_REACT_TOPIC'] === 'ag-ui-client-tools') {
    config.testMatch = '**/react-ag-ui-client-tools-preview.spec.ts';
    if (Array.isArray(config.webServer)) {
      config.webServer = config.webServer.filter(server =>
        [localURL, 'http://localhost:4325', 'http://127.0.0.1:4640/__ready'].includes(server.url ?? '')
      );
    }
  }
  if (environment['WEBSITE_E2E_REACT_TOPIC'] === 'runtimes-mastra') {
    config.testMatch = '**/react-mastra-preview.spec.ts';
    if (Array.isArray(config.webServer)) {
      config.webServer = config.webServer.filter(server =>
        [localURL, 'http://127.0.0.1:4641/__ready'].includes(server.url ?? '')
      );
    }
  }
  if (environment['WEBSITE_E2E_REACT_TOPIC'] === 'runtimes-microsoft-agent-framework') {
    config.testMatch = '**/react-maf-preview.spec.ts';
    config.workers = 1;
    config.fullyParallel = false;
    config.retries = 0;
    config.outputDir = resolve(__dirname, '../../test-results/native-maf-website');
    if (Array.isArray(config.webServer)) {
      config.webServer = config.webServer.filter(server =>
        [localURL, 'http://127.0.0.1:4642/__ready'].includes(server.url ?? '')
      );
    }
  }
  if (environment['WEBSITE_E2E_REACT_TOPIC'] === 'runtimes-aws-strands') {
    config.testMatch = '**/react-strands-preview.spec.ts';
    config.workers = 1;
    config.fullyParallel = false;
    config.retries = 0;
    config.outputDir = resolve(__dirname, '../../test-results/native-strands-website');
    if (Array.isArray(config.webServer)) {
      config.webServer = config.webServer.filter(server =>
        [localURL, 'http://127.0.0.1:4643/__ready'].includes(server.url ?? '')
      );
    }
  }
  if (environment['WEBSITE_E2E_REACT_TOPIC'] === 'chat-theming') {
    config.testMatch = '**/react-theming-preview.spec.ts';
    config.workers = 1;
    config.fullyParallel = false;
    config.retries = 0;
    config.outputDir = resolve(__dirname, '../../output/playwright/chat-theming-website');
    if (Array.isArray(config.webServer)) {
      config.webServer = config.webServer.filter(server => [localURL, 'http://127.0.0.1:4644/__ready'].includes(server.url ?? '')).map(server => ({ ...server, reuseExistingServer: false, gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 5000 } }));
    }
  }
  if (environment['WEBSITE_E2E_REACT_TOPIC'] === 'chat-debug') {
    config.testMatch = '**/react-debug-preview.spec.ts';
    config.workers = 1;
    config.fullyParallel = false;
    config.retries = 0;
    config.outputDir = resolve(__dirname, '../../output/playwright/chat-debug-website');
    if (Array.isArray(config.webServer)) {
      config.webServer = config.webServer
        .filter(server => [localURL, 'http://127.0.0.1:4645/__ready'].includes(server.url ?? ''))
        .map(server => ({ ...server, reuseExistingServer: false, gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 5000 } }));
    }
  }
  if (environment['WEBSITE_E2E_REACT_TOPIC'] === 'ag-ui-a2ui' && shouldStartLocalServer && !productionMode) {
    config.testMatch = '**/react-ag-ui-a2ui-preview.spec.ts';
    config.workers = 1;
    config.fullyParallel = false;
    config.retries = 0;
    config.outputDir = resolve(__dirname, '../../output/playwright/ag-ui-a2ui-website');
    if (Array.isArray(config.webServer)) {
      config.webServer = config.webServer
        .filter(server => [localURL, 'http://127.0.0.1:4647'].includes(server.url ?? ''))
        .map(server => ({ ...server, reuseExistingServer: false, gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 15000 } }));
    }
  }
  if (environment['WEBSITE_E2E_REACT_TOPIC'] === 'chat-a2ui') {
    config.testMatch = '**/react-chat-a2ui-preview.spec.ts';
    config.workers = 1;
    config.fullyParallel = false;
    config.retries = 0;
    config.outputDir = resolve(__dirname, '../../output/playwright/chat-a2ui-website');
    if (Array.isArray(config.webServer)) {
      config.webServer = config.webServer
        .filter(server => [localURL, 'http://127.0.0.1:4646'].includes(server.url ?? ''))
        .map(server => ({ ...server, reuseExistingServer: false, gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 5000 } }));
    }
  }
  return config;
};

/** Run the served-copy contract without starting unrelated example runtimes. */
export const createPublicCopyPlaywrightConfig = (
  environment: WebsitePlaywrightEnvironment = process.env
) => {
  const config = createWebsitePlaywrightConfig({
    ...environment,
    WEBSITE_E2E_MODE: 'production',
    BASE_URL: undefined,
    PRODUCTION_SMOKE: undefined,
    CUSTOM_RUNTIME_BFCACHE: undefined,
    WEBSITE_E2E_REACT_TOPIC: undefined,
    PLAYWRIGHT_REUSE_EXISTING_SERVER: undefined,
  });
  return defineConfig({
    ...config,
    testMatch: '**/public-copy.spec.ts',
    // The first server owns the production build, content link, and Website.
    webServer: Array.isArray(config.webServer)
      ? config.webServer.slice(0, 1)
      : config.webServer,
  });
};

// Both gates run after public-copy has built the site and linked its MDX.
// Keep the readiness check and teardown under Playwright's ownership.
export function createPrebuiltWebsitePlaywrightConfig(
  suite: 'built' | 'bfcache',
  environment: WebsitePlaywrightEnvironment = process.env
) {
  if (environment['BASE_URL']) throw new Error('Prebuilt Website suites do not support BASE_URL');
  const built = suite === 'built';
  const config = createWebsitePlaywrightConfig({
    CI: environment['CI'],
    WEBSITE_METRICS_PHASE: environment['WEBSITE_METRICS_PHASE'],
    WEBSITE_E2E_MODE: built ? 'production' : undefined,
    CUSTOM_RUNTIME_BFCACHE: built ? undefined : 'true',
  });
  const servers = Array.isArray(config.webServer) ? config.webServer : [];
  const website = {
    command: 'test -s .next/BUILD_ID && test -d content && exec npx next start --hostname 127.0.0.1 --port 4308',
    cwd: '../../dist/apps/website',
    url: 'http://127.0.0.1:4308/',
    env: { GROWTH_FORM_POLICY: 'growth_v1', NEXT_PUBLIC_COCKPIT_RUNTIME_BASE_URL: '' },
    reuseExistingServer: false,
    timeout: 120_000,
  };
  if (!built) {
    return defineConfig({ ...config, webServer: [website, ...servers.slice(1)] });
  }

  return defineConfig({
    ...config,
    webServer: [website],
    workers: 2,
    reporter: environment['WEBSITE_METRICS_PHASE']
      ? [['line'], ['html', { open: 'never' }], ['./e2e/reporters/website-cost.ts']]
      : [['line'], ['html', { open: 'never' }]],
    testMatch: [
      '**/blog-*.spec.ts',
      '**/docs-framework.spec.ts',
      '**/home-{hero,capabilities,airport,architecture,no-runtime,editorial,stage,bundle}.spec.ts',
    ],
    grep: /@built\b|\bhome-[\w-]+\.spec\.ts\b/,
  });
}

export default createWebsitePlaywrightConfig();
