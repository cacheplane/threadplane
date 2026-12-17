// Run after nx run-many -t build -p angular,react. All app imports resolve
// inside clean npm consumers. The workspace supplies build and test tools.
import assert from 'node:assert/strict';
import { parse } from 'yaml';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { packLocalArtifacts, runConsumer } from './verify-packages.mjs';
import { adapters, adapterApp } from './a2ui-v1-adapter.mjs';

const root = resolve(import.meta.dirname, '../..');
const dir = mkdtempSync(join(tmpdir(), 'threadplane-v1-'));
async function angularLinker(app) {
  const require = createRequire(join(app, 'package.json'));
  const { default: linker } = await import(
    pathToFileURL(require.resolve('@angular/compiler-cli/linker/babel'))
  );
  const { transformAsync } = await import(
    pathToFileURL(require.resolve('@babel/core'))
  );
  return {
    name: 'link',
    setup(builder) {
      builder.onLoad({ filter: /\.mjs$/ }, async ({ path }) => {
        const code = readFileSync(path, 'utf8');
        if (!code.includes('ɵɵngDeclare')) return;
        const output = await transformAsync(code, {
          filename: path,
          babelrc: false,
          configFile: false,
          plugins: [linker],
          compact: true,
        });
        return { contents: output.code, loader: 'js' };
      });
    },
  };
}

const form = `
 import {createA2uiRuntime,basicCatalogId} from '@threadplane/a2ui/v1';
 const surfaceId='guest-form';
 const guest={'@path':'/guest'};
 const checks=[{condition:{'@call':'required',args:{value:guest}},message:'Guest required'}];
 const components=[
 {id:'root',component:'Column',children:['name','save']},
 {id:'name',component:'TextField',label:'Name',value:guest,'@checks':checks,'@accessibility':{label:{'@path':'/label'},description:'Enter your name'}},
 {id:'save',component:'Button',child:'label','@checks':checks,action:{event:{name:'saveGuest',context:{guest}}}},
 {id:'label',component:'Text',text:'Save guest'}
 ];
 const createSurface={surfaceId,catalogId:basicCatalogId,sendDataModel:true};
 const dataModel={guest:'',label:'Guest name'};
 window.sent=[];
 const runtime=createA2uiRuntime({allowDataModel:true,send:(frame,meta)=>window.sent.push({frame,meta})});
 window.apply=frame=>runtime.apply({version:'1.0',...frame});
 window.start=inline=>{
 if(inline)window.apply({createSurface:{...createSurface,dataModel,components}});
 else{
 window.apply({createSurface});
 window.apply({updateComponents:{surfaceId,components}});
 window.apply({updateDataModel:{surfaceId,value:dataModel}});
 }
 };
 window.start(true);
`;
const angularApp = `
 import {A2uiV1SurfaceComponent} from '@threadplane/angular/a2ui/v1';
 import {createComponent,provideZonelessChangeDetection} from '@angular/core';
 import {createApplication} from '@angular/platform-browser';
 const app=await createApplication({providers:[provideZonelessChangeDetection()]});
 const ref=createComponent(A2uiV1SurfaceComponent,{environmentInjector:app.injector,hostElement:document.querySelector('main')});
 ref.setInput('runtime',runtime);
 ref.setInput('surfaceId',surfaceId);
 app.attachView(ref.hostView);
 app.tick();
`;
const reactApp = `
 import {A2uiV1Surface} from '@threadplane/react/a2ui/v1';
 import {createElement} from 'react';
 import {createRoot} from 'react-dom/client';
 createRoot(document.querySelector('main')).render(createElement(A2uiV1Surface,{runtime,surfaceId}));
`;
async function markdown(page) {
  const cases = parse(
    readFileSync(
      join(root, 'libs/a2ui/schemas/v1/markdown_subset.yaml'),
      'utf8'
    )
  );
  const selectors = {
    emphasis: 'em',
    strong: 'strong',
    heading: 'h1,h2,h3,h4,h5,h6,[role="heading"]',
    list_item: 'li',
    code: 'code',
    image: 'img',
    link: 'a',
    html: 'script,iframe,object,embed',
  };
  for (const test of cases) {
    await page.evaluate((text) => {
      window.apply({
        createSurface: {
          surfaceId: 'guest-form',
          catalogId:
            'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
          components: [{ id: 'root', component: 'Text', text }],
        },
      });
    }, test.markdown);
    const host = page.locator('[data-a2ui-id="root"]');
    await host.waitFor({ state: 'attached', timeout: 4000 });
    assert.equal(
      (await page.locator('main').innerText()).replace(/\s+/g, ' ').trim(),
      test.expectVisibleText,
      test.name
    );
    for (const key of test.expectPresent)
      assert(await host.locator(selectors[key]).count(), test.name);
    for (const key of test.expectAbsent)
      assert.equal(await host.locator(selectors[key]).count(), 0, test.name);
    await page.evaluate(() =>
      window.apply({ deleteSurface: { surfaceId: 'guest-form' } })
    );
    await host.waitFor({ state: 'detached', timeout: 4000 });
  }
  console.log(cases.length, 'Markdown cases passed');
}

async function accessibility(page, axe) {
  await page.addScriptTag({ path: axe });
  const cases = parse(
    readFileSync(join(root, 'libs/a2ui/schemas/v1/accessibility.yaml'), 'utf8')
  );
  for (const test of cases) {
    await page.evaluate((messages) => {
      window.apply({ deleteSurface: { surfaceId: 'guest-form' } });
      for (const frame of messages) {
        const body = Object.values(frame).find(
          (value) => typeof value === 'object'
        );
        body.surfaceId = 'guest-form';
        window.apply(frame);
      }
    }, test.messages);
    await page
      .locator('[data-a2ui-id="root"]')
      .waitFor({ state: 'attached', timeout: 4000 });
    const { axeCore, accessibilityTree } = test.assertions;
    for (const [id, expected] of Object.entries(accessibilityTree)) {
      const host = page.locator('[data-a2ui-id="' + id + '"]');
      await host.waitFor({ state: 'attached', timeout: 4000 });
      if (expected.live)
        assert.equal(
          await host.getAttribute('aria-live'),
          expected.live,
          test.name
        );
      if (expected.hidden) {
        assert.equal(await host.getAttribute('aria-hidden'), 'true', test.name);
        assert.equal(await host.getAttribute('inert'), '', test.name);
      }
      const role =
        expected.role ??
        ((await host.locator('button').count()) ? 'button' : 'group');
      const control =
        role === 'group' ? host : host.getByRole(role, { includeHidden: true });
      if (expected.role) assert.equal(await control.count(), 1, test.name);
      if (expected.label) {
        if (expected.hidden || role === 'group')
          assert.equal(
            await control.getAttribute('aria-label'),
            expected.label,
            test.name
          );
        else
          assert.equal(
            await host
              .getByRole(role, { name: expected.label, exact: true })
              .count(),
            1,
            test.name
          );
      }
      if (expected.description)
        assert.equal(
          await control.getAttribute('aria-description'),
          expected.description,
          test.name
        );
      if (expected.checked !== undefined)
        assert.equal(await control.isChecked(), expected.checked, test.name);
    }
    if (axeCore) {
      const errors = await page.evaluate(
        async (rules) =>
          (
            await window.axe.run(document.querySelector('main'), {
              runOnly: { type: 'rule', values: rules },
            })
          ).violations.map((v) => v.id),
        axeCore
      );
      assert.deepEqual(errors, [], test.name);
    }
    await page.evaluate(() =>
      window.apply({ deleteSurface: { surfaceId: 'guest-form' } })
    );
    await page
      .locator('[data-a2ui-id="root"]')
      .waitFor({ state: 'detached', timeout: 4000 });
  }
  console.log(cases.length, 'accessibility cases passed');
}

async function disclosures(page) {
  const cases = parse(
    readFileSync(
      join(root, 'libs/a2ui/schemas/v1/adapter_conformance.yaml'),
      'utf8'
    )
  );
  for (const name of ['tabs_switch_content', 'modal_open_shows_content']) {
    const [start, step] = cases.find((test) => test.name === name).steps;
    await page.evaluate((messages) => {
      for (const frame of messages) {
        frame.createSurface.surfaceId = 'guest-form';
        window.apply(frame);
      }
    }, start.messages);
    if (step.op === 'user_input') {
      const panel = page.getByRole('tabpanel');
      await panel
        .getByText(start.expectViewTree.children[0].text)
        .waitFor({ timeout: 4000 });
      await page.getByRole('tab').nth(step.inputValue).press('Enter');
      await panel
        .getByText(step.expectViewTree.children[0].text)
        .waitFor({ timeout: 4000 });
      assert.equal(
        await panel.getByText(start.expectViewTree.children[0].text).count(),
        0
      );
    } else {
      const trigger = page
        .locator('[data-a2ui-id="open_btn"]')
        .getByRole('button', { name: 'Open Details' });
      await trigger.waitFor({ timeout: 4000 });
      assert.equal(await page.getByRole('dialog').count(), 0);
      await trigger.press('Enter');
      await page
        .getByRole('dialog')
        .getByText(step.expectViewTree.children[1].text)
        .waitFor({ timeout: 4000 });
      const [sent] = await page.evaluate(() => window.sent.splice(0));
      assert.deepEqual(
        { ...sent.frame.action, timestamp: undefined },
        {
          ...step.expectActions[0],
          timestamp: undefined,
          surfaceId: 'guest-form',
        }
      );
    }
    await page.evaluate(() =>
      window.apply({ deleteSurface: { surfaceId: 'guest-form' } })
    );
    await page
      .locator('[data-a2ui-id="root"]')
      .waitFor({ state: 'detached', timeout: 4000 });
    console.log(name, 'passed');
  }
}

async function exercise(browser, js, axe) {
  const page = await browser.newPage({ viewport: { width: 360, height: 700 } });
  const errors = [];
  page.on('pageerror', (error) => {
    errors.push(error);
    console.error(error);
  });
  await page.route('**/*', (route) =>
    route.request().url() === 'http://localhost/app.js'
      ? route.fulfill({ contentType: 'text/javascript', body: js })
      : route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><main></main><script type="module" src="/app.js"></script>',
        })
  );
  await page.goto('http://localhost/');
  for (const inline of [true, false]) {
    if (!inline) await page.evaluate(() => window.start(false));
    const field = page.getByRole('textbox', { name: 'Guest name' });
    const save = page.getByRole('button', { name: 'Save guest' });
    await field.waitFor({ timeout: 5000 });
    assert.equal(await save.isDisabled(), true);
    assert.equal(
      await field.getAttribute('aria-description'),
      'Enter your name'
    );
    await field.fill('Ada');
    await page.evaluate(() =>
      window.apply({
        updateDataModel: {
          surfaceId: 'guest-form',
          path: '/label',
          value: 'New name',
        },
      })
    );
    const renamed = page.getByRole('textbox', { name: 'New name' });
    await renamed.waitFor({ timeout: 3000 });
    assert(await renamed.evaluate((el) => el === document.activeElement));
    assert.equal(await save.isEnabled(), true);
    assert.equal(await page.evaluate(() => window.sent.length), 0);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.sent.length === 1, null, {
      timeout: 3000,
    });
    const [{ frame, meta }] = await page.evaluate(() => window.sent.splice(0));
    assert.equal(frame.version, '1.0');
    assert.deepEqual(frame.action.context, { guest: 'Ada' });
    assert.equal(
      meta.a2uiRendererDataModel.surfaces['guest-form'].guest,
      'Ada'
    );
    await page.evaluate(() =>
      window.apply({ deleteSurface: { surfaceId: 'guest-form' } })
    );
    await save.waitFor({ state: 'detached', timeout: 3000 });
  }
  // Stub navigation before creating a local action. Creation must stay
  // passive. A real keyboard activation may open the URL exactly once.
  await page.evaluate(() => {
    window.opened = [];
    window.open = (...args) => {
      window.opened.push(args);
      return null;
    };
    window.apply({
      createSurface: {
        surfaceId: 'guest-form',
        catalogId:
          'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
        components: [
          {
            id: 'root',
            component: 'Button',
            child: 'title',
            action: {
              functionCall: {
                '@call': 'openUrl',
                args: { url: 'https://example.invalid/help' },
              },
            },
          },
          { id: 'title', component: 'Text', text: 'Help' },
        ],
      },
    });
  });
  const help = page.getByRole('button', { name: 'Help' });
  await help.waitFor({ timeout: 3000 });
  assert.deepEqual(await page.evaluate(() => window.opened), []);
  await help.press('Enter');
  await page.waitForFunction(() => window.opened.length > 0, null, {
    timeout: 3000,
  });
  assert.deepEqual(await page.evaluate(() => window.opened), [
    ['https://example.invalid/help', '_blank', 'noopener,noreferrer'],
  ]);
  assert.deepEqual(await page.evaluate(() => window.sent), []);
  // A synthetic click during the browser's transient activation window
  // must never reuse the preceding gesture.
  await help.evaluate((el) => el.click());
  assert.equal(await page.evaluate(() => window.opened.length), 1);
  const [denied] = await page.evaluate(() => window.sent.splice(0));
  assert.equal(denied.frame.error.code, 'EXPRESSION_ERROR');
  assert.equal(denied.frame.error.surfaceId, 'guest-form');
  await accessibility(page, axe);
  await markdown(page);
  await disclosures(page);
  assert.deepEqual(errors, []);
  await page.close();
}

async function consumer(browser, tarballs, major) {
  const framework = major ? 'angular' : 'react';
  const app = join(dir, framework + (major ?? ''));
  mkdirSync(app);
  const dependencies = Object.fromEntries(
    Object.entries(tarballs).filter(
      ([name]) => !name.endsWith(major ? '/react' : '/angular')
    )
  );
  dependencies['axe-core'] = '4.14.1';
  dependencies.typescript = major === 22 ? '6.0' : '5.9';
  if (major) {
    dependencies['@babel/core'] = major === 22 ? '8' : '7';
    for (const name of [
      'common',
      'compiler',
      'compiler-cli',
      'core',
      'platform-browser',
      'router',
    ])
      dependencies['@angular/' + name] = String(major);
  } else
    Object.assign(dependencies, {
      react: '19.2.4',
      'react-dom': '19.2.4',
      '@types/react': '19',
      '@types/react-dom': '19',
    });
  writeFileSync(
    join(app, 'package.json'),
    JSON.stringify({ private: true, type: 'module', dependencies })
  );
  const install = [
    'install',
    '--no-fund',
    '--no-audit',
    '--ignore-scripts',
    '--prefer-offline',
  ];
  runConsumer('npm', install, app);
  assert(!existsSync(join(app, 'node_modules/@a2ui/web_core')));
  const locked = () =>
    JSON.parse(readFileSync(join(app, 'package-lock.json'))).packages;
  console.log(
    framework,
    locked()['node_modules/' + (major ? '@angular/core' : 'react')].version
  );
  const chat = major ? 'ChatComponent' : 'Chat';
  const plugins = major ? [await angularLinker(app)] : [];
  const baseline =
    `export {${chat}} from '@threadplane/${framework}/chat';` +
    (major
      ? "export {createApplication} from '@angular/platform-browser';"
      : "export {createRoot} from 'react-dom/client';");
  const previous =
    baseline +
    `export {${
      major
        ? 'A2uiSurfaceComponent,createA2uiSurfaceStore,a2uiBasicCatalog'
        : 'A2uiSurface'
    }} from '@threadplane/${framework}/a2ui';`;
  async function bundle(label, contents) {
    const result = await build({
      stdin: { contents, resolveDir: app },
      absWorkingDir: app,
      bundle: true,
      write: false,
      metafile: true,
      minify: true,
      format: 'esm',
      platform: 'browser',
      target: 'es2022',
      legalComments: 'none',
      define: {
        ngDevMode: 'false',
        ngJitMode: 'false',
        'process.env.NODE_ENV': '"production"',
      },
      plugins,
    });
    const bytes = result.outputFiles[0].contents;
    const inputs = Object.keys(result.metafile.inputs);
    assert.equal(
      inputs.some((path) =>
        /(@a2ui\/web_core|a2ui\/src\/v1|a2ui\/v1\/)/.test(path)
      ),
      label === 'v1' || label === 'adapter'
    );
    const used = Object.entries(
      Object.values(result.metafile.outputs)[0].inputs
    );
    assert(
      !used.some(
        ([file, entry]) =>
          /\/lit(-|\/)|@lit\//.test(file) && entry.bytesInOutput
      )
    );
    console.log(label, bytes.length, 'bytes', gzipSync(bytes).length, 'gzip');
    return result.outputFiles[0].text;
  }
  await bundle('chat', baseline);
  await bundle('legacy', previous);
  const protocol = locked()['node_modules/@threadplane/a2ui'];
  assert.deepEqual(protocol.dependencies ?? {}, {});
  assert.deepEqual(protocol.peerDependencies ?? {}, {});
  const engine = readFileSync(
    join(app, 'node_modules/@threadplane/a2ui/src/v1/engine.generated.js'),
    'utf8'
  );
  for (const notice of [
    '@a2ui/web_core 0.18.0',
    'zod 4.6.7',
    '@preact/signals-core ',
    'zod-to-json-schema ',
  ])
    assert(engine.includes(notice));
  const view = major ? 'A2uiV1SurfaceComponent' : 'A2uiV1Surface';
  writeFileSync(
    join(app, 'consumer.ts'),
    `
    import {createA2uiRuntime, type Outbound} from '@threadplane/a2ui/v1';
    import {${view}} from '@threadplane/${framework}/a2ui/v1';
    const sent: Outbound[] = [];
    const runtime = createA2uiRuntime({send: frame => sent.push(frame)});
    const surface: ${
      major
        ? "ReturnType<InstanceType<typeof A2uiV1SurfaceComponent>['runtime']>"
        : "Parameters<typeof A2uiV1Surface>[0]['runtime']"
    } = runtime;
    surface.dispose();
  `
  );
  runConsumer(
    process.execPath,
    [
      join(app, 'node_modules/typescript/bin/tsc'),
      '--strict',
      '--noEmit',
      '--moduleResolution',
      'bundler',
      '--module',
      'esnext',
      '--target',
      'es2022',
      'consumer.ts',
    ],
    app
  );
  assert(
    !Object.keys(locked()).some((path) => path.endsWith('/@a2ui/web_core'))
  );
  runConsumer(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      (major ? "import '@angular/compiler';" : '') +
        `import '@threadplane/${framework}/a2ui/v1';`,
    ],
    app
  );
  await exercise(
    browser,
    await bundle('v1', previous + form + (major ? angularApp : reactApp)),
    join(app, 'node_modules/axe-core/axe.min.js')
  );
  await adapters(browser, await bundle('adapter', adapterApp(major)));
  console.log(framework, major ?? 19, 'browser passed');
}

const browser = await chromium.launch();
try {
  const packages = packLocalArtifacts(root, dir, ['angular', 'react'], {
    optionalPeers: ['a2ui'],
  });
  for (const [name, file] of Object.entries(packages))
    console.log(name, statSync(file.slice(5)).size, 'packed bytes');
  for (const version of [null, 20, 21, 22])
    await consumer(browser, packages, version);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
