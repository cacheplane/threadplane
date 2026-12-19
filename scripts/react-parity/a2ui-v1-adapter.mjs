// Runs only in an isolated, installed Chromium consumer. Observe the SDK's
// resolver and error channel separately from the public view and wire output.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import Ajv from 'ajv/dist/2020.js';

const fixture = (name) =>
  readFileSync(
    new URL('../../libs/a2ui/schemas/v1/' + name, import.meta.url),
    'utf8'
  );
const cases = parse(fixture('adapter_conformance.yaml'));
const outbound = new Ajv({ strict: false, validateFormats: false })
  .addSchema(JSON.parse(fixture('common_types.json')))
  .compile(JSON.parse(fixture('renderer_to_agent.json')));
const surfaceId = 'adapter_surface';

const setup = `
import {createA2uiRuntime} from '@threadplane/a2ui/v1';
import {NodeResolver,MessageProcessor} from './node_modules/@threadplane/a2ui/src/v1/engine.generated.js';
const get=MessageProcessor.prototype.getSurface;
const watched=new WeakSet();
MessageProcessor.prototype.getSurface=function(id){
  const surface=get.call(this,id);
  if(surface && !watched.has(surface)){
    watched.add(surface);
    surface.onError.subscribe(e=>window.diagnostics.push({...e,surfaceId:id}));
  }
  return surface;
};
const register=NodeResolver.prototype.registerNode;
NodeResolver.prototype.registerNode=function(node,options){
  window.resolver=this;
  window.tracked.push(node);
  return register.call(this,node,options);
};
window.open=(url)=>{window.opened.push(url);return null};
window.start=({catalogs,strictMode,fallbacks})=>{
  window.sent=[];window.diagnostics=[];window.opened=[];window.tracked=[];
  window.runtime=createA2uiRuntime({catalogs,strictMode,renderFallbacks:fallbacks,
    send:frame=>window.sent.push(frame),
    localActions:{incrementCounter:{path:'/counter',update:(value,args)=>{
      if(args.path!=='/counter'||typeof args.step!=='number'||typeof value!=='number') throw Error('Invalid increment');
      return value+args.step;
    }}},
    agentFunctions:[{catalogId:'https://example.com/catalogs/account/v1/catalog.json',name:'lookupAccount',
      acceptArgs:args=>typeof args.accountId==='string',acceptResult:value=>typeof value==='string'}]
  });
  window.mount(window.runtime);
};
window.stop=()=>{window.unmount();window.runtime.dispose()};
`;
export function adapterApp(angular) {
  return (
    setup +
    (angular
      ? `
import '@angular/compiler';
import {Component,createComponent,provideZonelessChangeDetection} from '@angular/core';
import {createApplication} from '@angular/platform-browser';
import {a2uiBasicCatalog} from '@threadplane/angular/a2ui';
import {A2uiV1SurfaceComponent} from '@threadplane/angular/a2ui/v1';
class Badge {}
Component({standalone:true,inputs:['badgeText'],template:'{{badgeText}}'})(Badge);
const app=await createApplication({providers:[provideZonelessChangeDetection()]});
window.mount=runtime=>{
  const ref=createComponent(A2uiV1SurfaceComponent,{environmentInjector:app.injector,hostElement:document.querySelector('main')});
  ref.setInput('runtime',runtime);
  ref.setInput('surfaceId','adapter_surface');
  ref.setInput('catalog',{...a2uiBasicCatalog(),StatusBadge:Badge});
  app.attachView(ref.hostView);app.tick();
  window.unmount=()=>{ref.destroy();document.body.replaceChildren(document.createElement('main'))};
};
`
      : `
import {createRoot} from 'react-dom/client';
import {createElement} from 'react';
import {a2uiBasicCatalog} from '@threadplane/react/a2ui';
import {A2uiV1Surface} from '@threadplane/react/a2ui/v1';
window.mount=runtime=>{
  const root=createRoot(document.querySelector('main'));
  const catalog={...a2uiBasicCatalog(),StatusBadge:({props})=>createElement('span',null,props.badgeText)};
  root.render(createElement(A2uiV1Surface,{runtime,surfaceId:'adapter_surface',catalog}));
  window.unmount=()=>root.unmount();
};
`)
  );
}
const settle = (page) =>
  page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done()))
      )
  );
const host = (page, id) => page.locator('[data-a2ui-id="' + id + '"]');
async function input(page, id, value) {
  const target = host(page, id);
  if (await target.getByRole('tab').count())
    return target.getByRole('tab').nth(value).press('Enter');
  if (Array.isArray(value))
    return target.getByRole('radio', { name: 'Option B' }).check();
  const control = target.locator('input,textarea');
  if (typeof value === 'boolean') return control.setChecked(value);
  if (typeof value === 'number')
    return control.evaluate((el, n) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      ).set.call(el, String(n));
      for (const type of ['input', 'change'])
        el.dispatchEvent(new Event(type, { bubbles: true }));
    }, value);
  // Chromium normalizes datetime-local inputs with zero seconds to minutes.
  await control.fill(
    (await control.getAttribute('type')) === 'datetime-local'
      ? value.replace(/:00$/, '')
      : value
  );
  await control.dispatchEvent('change');
}

// Read the mounted hierarchy in DOM order. A placeholder has no element.
// Match projected validation state and active tab/modal content to that DOM.
function snapshot(id) {
  const el = document.querySelector('main');
  const root = window.runtime.surface(id)?.root;
  const selector = '[data-a2ui-id]';
  function visit(node, parent, index = 0) {
    const children = Array.from(parent.querySelectorAll(selector)).filter(
      (child) => (child.parentElement.closest(selector) ?? el) === parent
    );
    const host = children[index];
    const value = {
      id: node.id,
      type: node.type,
      state: node.state,
      occupiesLayout: node.occupiesLayout,
      ...node.props,
    };
    if (!node.occupiesLayout) return value;
    if (host?.dataset.a2uiId !== node.id)
      throw Error(
        'Expected ' +
          node.id +
          ' under ' +
          parent.dataset.a2uiId +
          ' got ' +
          host?.dataset.a2uiId
      );
    if (node.type === 'Text') value.text = host.textContent.trim();
    if (node.type === 'StatusBadge') value.badgeText = host.textContent.trim();
    if (node.type === 'TextField') {
      const control = host.querySelector('input,textarea');
      value.value = control.value;
      value.isValid = control.getAttribute('aria-invalid') !== 'true';
      value.validationErrors = Array.from(
        host.querySelectorAll('[role="alert"]'),
        (item) => item.innerText.trim()
      );
      value.hints = Array.from(
        host.querySelectorAll('.a2ui-text-caption'),
        (item) => item.innerText.trim()
      );
      for (const result of node.props.validationResults ?? []) {
        if (
          !result.valid &&
          ['warning', 'info'].includes(result.severity) &&
          (!value.hints.includes(result.message) ||
            !control.getAttribute('aria-description')?.includes(result.message))
        )
          throw Error('Missing visible or accessible feedback for ' + node.id);
      }
    }
    if (node.type === 'Slider')
      value.value = Number(host.querySelector('input').value);
    if (node.type === 'CheckBox')
      value.value = host.querySelector('input').checked;
    if (node.type === 'ChoicePicker')
      value.value = Array.from(host.querySelectorAll('input')).flatMap(
        (item, i) => (item.checked ? [node.props.options[i].value] : [])
      );
    if (node.type === 'DateTimeInput') {
      const raw = host.querySelector('input').value;
      value.value =
        raw.length === 16 && node.props.value?.endsWith(':00')
          ? raw + ':00'
          : raw;
    }
    if (['Image', 'AudioPlayer', 'Video'].includes(node.type))
      value.url = host
        .querySelector('img,video,audio,source')
        ?.getAttribute('src');
    let mounted = node.children;
    if (node.type === 'Tabs')
      mounted = [
        mounted[
          Array.from(host.querySelectorAll('[role="tab"]')).findIndex(
            (t) => t.getAttribute('aria-selected') === 'true'
          )
        ],
      ];
    // Angular retains the closed dialog shell and mounts its content on open.
    if (node.type === 'Modal' && !host.querySelector('dialog[open], [role="dialog"]:not(dialog)'))
      mounted = mounted.slice(0, 1);
    let position = 0;
    value.children = mounted.map((c) =>
      visit(c, host, c.occupiesLayout ? position++ : position)
    );
    const actual = Array.from(host.querySelectorAll(selector)).filter(
      (c) => c.parentElement.closest(selector) === host
    );
    if (position !== actual.length)
      throw Error('Unexpected children of ' + node.id);
    return value;
  }
  return root ? visit(root, el) : null;
}
function compare(actual, expected) {
  if (Array.isArray(expected)) {
    assert.equal(actual?.length, expected.length);
    expected.forEach((v, i) => compare(actual[i], v));
  } else if (expected && typeof expected === 'object') {
    for (const [k, v] of Object.entries(expected)) {
      assert(
        Object.hasOwn(actual, k),
        'Missing ' + k + ' in ' + JSON.stringify(actual)
      );
      compare(actual[k], v);
    }
  } else assert.deepEqual(actual, expected);
}
function wire(actual, expected) {
  if (expected?.$match === 'any') {
    assert(actual != null);
    return actual;
  }
  if (Array.isArray(expected))
    return expected.map((v, i) => wire(actual?.[i], v));
  if (expected && typeof expected === 'object')
    return Object.fromEntries(
      Object.entries(expected).map(([k, v]) => [k, wire(actual?.[k], v)])
    );
  return expected;
}
async function scenario(page, test) {
  await page.evaluate((t) => window.start(t), {
    catalogs: test.catalogs,
    strictMode: test.strictMode,
    fallbacks: test.steps.some((s) =>
      s.expectErrors?.some((e) => e.code === 'CYCLIC_REFERENCE')
    ),
  });
  let lastCallId;
  for (const step of test.steps) {
    const target = host(page, step.targetNode);
    const paths = [
      ...(step.expectSameViewIdentity ?? []),
      ...(step.expectNewViewIdentity ?? []),
    ];
    const identity = (path) =>
      page.locator('[data-a2ui-id]').nth(path === 'root' ? 0 : 1);
    const before = await Promise.all(
      paths.map((path) => identity(path).elementHandle())
    );
    switch (step.op) {
      case 'process_messages':
        await page.evaluate(
          (messages) => messages.forEach((m) => window.runtime.apply(m)),
          JSON.parse(JSON.stringify(step.messages), (_, v) =>
            v?.$ref === 'lastCallId' ? lastCallId : v
          )
        );
        break;
      case 'user_input':
        await input(page, step.targetNode, step.inputValue);
        break;
      case 'user_gesture':
        await target.locator('button').click();
        break;
      case 'programmatic_invoke':
        await target.locator('button').evaluate((el) => el.click());
        break;
      case 'unmount_surface':
        await page.evaluate(() => window.stop());
        break;
      default:
        throw Error(step.op);
    }
    await settle(page);
    for (const [i, path] of paths.entries()) {
      assert.equal(
        await identity(path).evaluate((el, old) => el === old, before[i]),
        !!step.expectSameViewIdentity
      );
      await before[i].dispose();
    }
    const captured = await page.evaluate(
      (id) => ({
        data: window.runtime.model(id),
        sent: window.sent.splice(0),
        errors: window.diagnostics.splice(0),
        opened: window.opened,
        theme: window.resolver?.surface.theme,
        color: getComputedStyle(
          document.querySelector('main')
        ).getPropertyValue('--a2ui-color-primary'),
      }),
      surfaceId
    );
    for (const m of captured.sent) {
      assert(outbound(m), JSON.stringify(outbound.errors));
      if (m.callAgentFunction) lastCallId = m.callAgentFunction.functionCallId;
    }
    if (step.expectOutbound)
      assert.deepEqual(captured.sent, wire(captured.sent, step.expectOutbound));
    if (step.expectActions)
      compare(
        captured.sent.flatMap((m) => (m.action ? [m.action] : [])),
        step.expectActions
      );
    if (step.expectErrors) {
      assert.equal(captured.errors.length, step.expectErrors.length);
      for (const [i, entry] of step.expectErrors.entries()) {
        const { message, ...fields } = entry;
        compare(captured.errors[i], fields);
        if (message) assert(captured.errors[i].message.includes(message));
      }
    }
    if (
      test.name.startsWith('user_activation') &&
      step.op !== 'process_messages'
    )
      assert.equal(captured.opened.length, 1);
    if (step.expectViewTree)
      compare(await page.evaluate(snapshot, surfaceId), step.expectViewTree);
    if (step.expectDataModel)
      assert.deepEqual(captured.data, step.expectDataModel);
    if (step.expectSurfaceRemoved) {
      assert.equal(captured.data, undefined);
      assert.equal(await host(page, 'root').count(), 0);
    }
    if (step.expectThemeAbsent) {
      assert.deepEqual(captured.theme ?? {}, {});
      assert.equal(captured.color, '');
    }
    for (const id of step.expectDisposedNodes ?? []) {
      assert.equal(await host(page, id).count(), 0);
      assert(
        await page.evaluate(
          (id) => window.tracked.find((n) => n.componentId === id)?.disposed,
          id
        )
      );
    }
    if (step.expectActiveSubscriptions !== undefined) {
      const count = await page.evaluate(
        () =>
          window.resolver.modelSubs.length +
          window.resolver.surface.dataModel.subscriptions.size +
          window.resolver.activeNodeCount
      );
      assert.equal(count, step.expectActiveSubscriptions);
      assert(
        await page.evaluate(
          () =>
            window.resolver.disposed && window.tracked.every((n) => n.disposed)
        )
      );
    }
    for (const [id, expected] of Object.entries(
      step.expectAccessibilityTree ?? {}
    )) {
      const h = host(page, id);
      if (expected.role) {
        const el = h.getByRole(expected.role, {
          name: expected.label,
          exact: true,
        });
        assert.equal(await el.count(), 1);
        if (expected.description)
          assert.equal(
            await el.getAttribute('aria-description'),
            expected.description
          );
      }
      if (expected.live)
        assert.equal(await h.getAttribute('aria-live'), expected.live);
      if (expected.hidden)
        assert.equal(await h.getAttribute('aria-hidden'), 'true');
    }
  }
  if (test.steps.at(-1).op !== 'unmount_surface')
    await page.evaluate(() => window.stop());
}

export async function adapters(browser, js) {
  const page = await browser.newPage({ viewport: { width: 360, height: 700 } });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) =>
    route.request().url() === 'http://localhost/'
      ? route.fulfill({
          contentType: 'text/html',
          body: '<main></main><script type="module" src="/app.js"></script>',
        })
      : route.request().url() === 'http://localhost/app.js'
      ? route.fulfill({ contentType: 'text/javascript', body: js })
      : route.abort()
  );
  await page.goto('http://localhost/');
  const failures = [];
  for (const test of cases) {
    try {
      await scenario(page, test);
      assert.deepEqual(errors.splice(0), []);
      console.log('PASS', test.name);
    } catch (e) {
      console.error(
        'FAIL',
        test.name,
        String(e).slice(0, 600),
        errors.splice(0)
      );
      failures.push(test.name);
      await page.reload();
    }
  }
  await page.close();
  assert.equal(cases.length, 22);
  assert.deepEqual(failures, []);
}
