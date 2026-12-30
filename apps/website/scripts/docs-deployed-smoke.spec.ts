// @vitest-environment node
import { expect, test } from 'vitest';
import {
  checkApiHeading,
  checkRuntime,
  checkScript,
  smokeDeployment,
} from '../deployed-smoke';
import { waitForDocsRevision } from './docs-deployment';

const preview = {
  WEBSITE_SMOKE_PHASE: 'preview',
  BASE_URL: 'https://threadplane-pr-7-cacheplane.vercel.app',
  EXAMPLES_URL: 'https://threadplane-examples-pr-7-cacheplane.vercel.app',
  DOCS_DEPLOYMENT_REVISION: 'a'.repeat(40),
  VERCEL_AUTOMATION_BYPASS_SECRET: 'website-secret',
  VERCEL_EXAMPLES_AUTOMATION_BYPASS_SECRET: 'examples-secret',
};

const production = {
  WEBSITE_SMOKE_PHASE: 'production',
  BASE_URL: 'https://threadplane.ai',
  EXAMPLES_URL: 'https://examples.threadplane.ai',
};

const immutable = {
  ...production,
  WEBSITE_SMOKE_PHASE: 'immutable',
  BASE_URL: 'https://threadplane-123abc456-cacheplane.vercel.app',
  VERCEL_AUTOMATION_BYPASS_SECRET: preview.VERCEL_AUTOMATION_BYPASS_SECRET,
};

test('only trusted, matching deployments can use protection credentials', () => {
  for (const key of Object.keys(preview)) {
    expect(() => smokeDeployment({ ...preview, [key]: '' })).toThrow();
  }
  for (const BASE_URL of [
    'https://user:pw@threadplane-pr-7-cacheplane.vercel.app',
    'http://localhost:4308',
    preview.BASE_URL + '/docs',
    preview.BASE_URL + '.test',
  ]) {
    expect(() => smokeDeployment({ ...preview, BASE_URL })).toThrow();
  }
  expect(() =>
    smokeDeployment({
      ...preview,
      EXAMPLES_URL: preview.EXAMPLES_URL.replace('-7-', '-8-'),
    })
  ).toThrow();
  expect(() =>
    smokeDeployment({ ...immutable, BASE_URL: production.BASE_URL })
  ).toThrow();
  expect(smokeDeployment({ ...preview, ...production }).bypass).toBeUndefined();
});

test('wrong revision, login redirect and login HTML fail preview identity', async () => {
  for (const response of [
    Response.json({ revision: 'b'.repeat(40) }),
    Response.redirect('https://login.test'),
    new Response('<html>Log in</html>'),
  ]) {
    await expect(
      waitForDocsRevision({
        origin: preview.BASE_URL,
        revision: preview.DOCS_DEPLOYMENT_REVISION,
        attempts: 1,
        fetchRevision: async () => response,
      })
    ).rejects.toThrow();
  }
});

test('missing chunks and script login pages fail even with a working hero', () => {
  const chunk = preview.BASE_URL + '/_next/static/chunks/app.js';
  checkScript(chunk, preview.BASE_URL, 200, 'text/javascript');
  for (const status of [404, 200]) {
    expect(() =>
      checkScript(chunk, preview.BASE_URL, status, 'text/html')
    ).toThrow();
  }
});

test('streaming requires the correct runtime host and parent policy', () => {
  const frame = preview.EXAMPLES_URL + '/langgraph/streaming';
  const csp = 'frame-ancestors ' + preview.BASE_URL;
  const check = (url: string, policy: string) =>
    checkRuntime(url, preview.EXAMPLES_URL, preview.BASE_URL, policy);
  check(frame, csp);
  expect(() => check(frame.replace('.app/', '.app.test/'), csp)).toThrow();
  for (const policy of [
    '',
    'frame-ancestors https://threadplane.ai',
    csp + ' *',
  ]) {
    expect(() => check(frame, policy)).toThrow();
  }
});

test('case-only cache collisions are rejected for either response format', () => {
  const html = '<article><h1>Mock<wbr/>Agent</h1></article>';
  checkApiHeading(html, 'MockAgent', 'html');
  expect(() => checkApiHeading(html, 'mockAgent', 'html')).toThrow();
  expect(() =>
    checkApiHeading('# mockAgent\n', 'MockAgent', 'markdown')
  ).toThrow();
});
