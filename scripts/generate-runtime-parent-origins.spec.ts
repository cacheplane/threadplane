import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GENERATED_RUNTIME_PARENT_ORIGINS_MODULE,
  exampleHeaderRoutes,
  generateRuntimeParentOriginPolicy,
  parseRuntimeParentPreviewOrigins,
} from './generate-runtime-parent-origins';

describe('generate runtime parent origins', () => {
  const source = JSON.parse(
    readFileSync(resolve(__dirname, '../runtime-parent-origins.json'), 'utf8')
  ) as unknown;

  it('uses the checked-in source for production/local origins and merges exact CI previews', () => {
    const policy = generateRuntimeParentOriginPolicy(source, [
      'https://website-pr-123.vercel.app',
      'https://website-pr-456.vercel.app',
    ]);

    expect(policy.childAllowedParentOrigins).toEqual([
      'https://threadplane.ai',
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost:3001',
      'http://127.0.0.1:3001',
      'http://localhost:4308',
      'http://127.0.0.1:4308',
      'https://website-pr-123.vercel.app',
      'https://website-pr-456.vercel.app',
    ]);
    expect(policy.cspFrameAncestors).toEqual(policy.childAllowedParentOrigins);
  });

  it('permits exact port 3001 parents in the CSP without broadening local embedding', () => {
    const policy = generateRuntimeParentOriginPolicy(source, []);
    const frameAncestors = policy.deploymentHeaders['Content-Security-Policy']
      .split('; ')
      .find((directive) => directive.startsWith('frame-ancestors '))
      ?.split(' ')
      .slice(1);

    expect(frameAncestors).toContain('http://localhost:3001');
    expect(frameAncestors).toContain('http://127.0.0.1:3001');
    expect(frameAncestors).toEqual(policy.childAllowedParentOrigins);
    expect(frameAncestors).not.toContain('http://localhost:3002');
    expect(frameAncestors).not.toContain('http://127.0.0.1:3002');
    expect(frameAncestors?.some((origin) => origin.includes('*'))).toBe(false);
  });

  it('deduplicates preview origins already present in the base source', () => {
    expect(
      generateRuntimeParentOriginPolicy(source, [
        'https://threadplane.ai',
        'https://website-pr-123.vercel.app',
        'https://website-pr-123.vercel.app',
      ]).childAllowedParentOrigins
    ).toEqual([
      'https://threadplane.ai',
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost:3001',
      'http://127.0.0.1:3001',
      'http://localhost:4308',
      'http://127.0.0.1:4308',
      'https://website-pr-123.vercel.app',
    ]);
  });

  it.each([
    ['wildcard', ['https://*.vercel.app']],
    ['suffix', ['.vercel.app']],
    ['path', ['https://website-pr-123.vercel.app/path']],
    ['insecure remote', ['http://website-pr-123.vercel.app']],
  ])('rejects invalid CI preview origin input: %s', (_name, previews) => {
    expect(() => generateRuntimeParentOriginPolicy(source, previews)).toThrow(
      'Invalid runtime parent origin policy'
    );
  });

  it('rejects source shape drift and never includes the retired Cockpit origin', () => {
    expect(() =>
      generateRuntimeParentOriginPolicy(
        { baseOrigins: ['https://threadplane.ai'], extra: true },
        []
      )
    ).toThrow('Invalid runtime parent origin policy');
    expect(
      generateRuntimeParentOriginPolicy(source, []).childAllowedParentOrigins
    ).not.toContain('https://cockpit.threadplane.ai');
  });

  it('rejects the retired Cockpit origin when CI supplies it as a preview', () => {
    expect(() =>
      generateRuntimeParentOriginPolicy(source, [
        'https://website-pr-123.vercel.app',
        'https://cockpit.threadplane.ai',
      ])
    ).toThrow('Invalid runtime parent origin policy');
  });

  it('returns frozen non-secret child and CSP inputs', () => {
    const policy = generateRuntimeParentOriginPolicy(source, []);

    expect(Object.isFrozen(policy)).toBe(true);
    expect(Object.isFrozen(policy.childAllowedParentOrigins)).toBe(true);
    expect(Object.isFrozen(policy.cspFrameAncestors)).toBe(true);
    expect(policy.compiledChildModule).toContain(
      'GENERATED_RUNTIME_PARENT_ORIGINS'
    );
    expect(policy.compiledChildModule).toContain('https://threadplane.ai');
    expect(policy.deploymentHeaders).toEqual({
      'Content-Security-Policy': expect.stringContaining(
        `frame-ancestors ${policy.cspFrameAncestors.join(' ')}`
      ),
      'Referrer-Policy': 'origin',
    });
    expect(policy.deploymentHeaders['Content-Security-Policy']).toContain(
      "connect-src 'self' https: http://localhost:* http://127.0.0.1:*"
    );
    expect(policy.deploymentHeaders['Content-Security-Policy']).not.toContain('[::1]');
    expect(policy.deploymentHeaders['Content-Security-Policy']).toContain("script-src 'self';");
    expect(policy.deploymentHeaders['Content-Security-Policy']).toContain(
      "; font-src 'self' https://fonts.gstatic.com;"
    );
    expect(policy.deploymentHeaders['Content-Security-Policy']).toContain(
      "; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;"
    );
    expect(policy.deploymentHeaders['Content-Security-Policy']).toMatch(
      /^default-src 'self';/
    );
    expect(JSON.stringify(policy)).not.toMatch(
      /apiKey|authorization|secret|token/i
    );
  });

  it('renders the checked-in compiled child module from the same base policy', () => {
    const policy = generateRuntimeParentOriginPolicy(source, []);
    const checkedInModule = readFileSync(
      resolve(__dirname, `../${GENERATED_RUNTIME_PARENT_ORIGINS_MODULE}`),
      'utf8'
    );

    expect(checkedInModule).toBe(policy.compiledChildModule);
  });

  it('replaces a prior preview policy with the base policy instead of carrying stale origins forward', () => {
    const previewModule = generateRuntimeParentOriginPolicy(source, [
      'https://website-pr-123.vercel.app',
    ]).compiledChildModule;
    const replacementModule = generateRuntimeParentOriginPolicy(
      source,
      parseRuntimeParentPreviewOrigins(undefined)
    ).compiledChildModule;

    expect(previewModule).toContain('https://website-pr-123.vercel.app');
    expect(replacementModule).not.toContain(
      'https://website-pr-123.vercel.app'
    );
    expect(replacementModule).toBe(
      generateRuntimeParentOriginPolicy(source, []).compiledChildModule
    );
  });

  it('parses only explicit newline-delimited CI preview origins', () => {
    expect(
      parseRuntimeParentPreviewOrigins(
        'https://website-pr-123.vercel.app\nhttps://website-pr-456.vercel.app\n'
      )
    ).toEqual([
      'https://website-pr-123.vercel.app',
      'https://website-pr-456.vercel.app',
    ]);
    expect(parseRuntimeParentPreviewOrigins(undefined)).toEqual([]);
    expect(() =>
      parseRuntimeParentPreviewOrigins('https://*.vercel.app')
    ).toThrow('Invalid runtime parent origin policy');
  });

  it('wires the authoritative artifact through assembly, Nx, deployment, and CI', () => {
    const assembly = readFileSync(
      resolve(__dirname, './assemble-examples.ts'),
      'utf8'
    );
    const scriptsProject = readFileSync(
      resolve(__dirname, './project.json'),
      'utf8'
    );
    const workflow = readFileSync(
      resolve(__dirname, '../.github/workflows/ci.yml'),
      'utf8'
    );

    expect(assembly).toContain('generateRuntimeParentOriginPolicy');
    expect(assembly).toContain('compiledChildModule');
    expect(assembly).toContain('...exampleHeaderRoutes(runtimeParentOriginPolicy)');
    expect(assembly).toContain('RUNTIME_PARENT_PREVIEW_ORIGINS');
    expect(scriptsProject).toContain('runtime-parent-origins.json');
    expect(scriptsProject).toContain('generate-runtime-parent-origins.ts');
    expect(workflow).toContain('runtime-parent-origins\\.json');
    expect(workflow).toContain('generate-runtime-parent-origins');
    expect(workflow).toContain('RUNTIME_PARENT_PREVIEW_ORIGINS');
    expect(workflow).toContain(
      '${{ steps.deploy_website.outputs.deployment_url }}'
    );
    expect(workflow).not.toContain('https://*.vercel.app');
  });

  it('allows WebAssembly and workers made from text only in the two Answer UI recordings', () => {
    const policy = generateRuntimeParentOriginPolicy(source, [
      'https://website-pr-123.vercel.app',
    ]);
    const routes = exampleHeaderRoutes(policy);
    const headers = (path: string) => {
      const matches = routes.filter(route => new RegExp(route.src).test(path));
      expect(matches, path).toHaveLength(1);
      expect(matches[0].continue).toBe(true);
      return matches[0].headers;
    };
    const base = policy.deploymentHeaders;
    expect(base['Content-Security-Policy']).not.toMatch(/unsafe-eval|blob:/);
    for (const root of ['/render/answer-ui', '/render/answer-ui/react'])
      for (const file of ['', '/', '/index.html', '/chunk-ABC.js'])
        expect(headers(root + file)).toEqual({
          ...base,
          'Content-Security-Policy': base['Content-Security-Policy'].replace(
            "script-src 'self';",
            "script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:;"
          ),
        });
    for (const path of ['/render/answer-ui-guide/', '/render/registry/', '/chat/a2ui/'])
      expect(headers(path)).toEqual(base);
  });

  it('lets every A2UI example load the icon font it links', () => {
    const csp = generateRuntimeParentOriginPolicy(source, []).deploymentHeaders[
      'Content-Security-Policy'
    ];
    const pages = [
      'cockpit/ag-ui/a2ui/angular/src/index.html',
      'cockpit/ag-ui/a2ui/react/index.html',
      'cockpit/chat/a2ui/angular/src/index.html',
      'cockpit/chat/a2ui/react/index.html',
    ];
    for (const page of pages) {
      const html = readFileSync(resolve(__dirname, '..', page), 'utf8');
      const sheet = /<link\s+rel="stylesheet"\s+href="(https:\/\/[^/"]+)\/css2\?family=Material\+Symbols\+Outlined/.exec(
        html
      );
      expect(sheet, page).not.toBeNull();
      // The policy names the stylesheet's host and the host its fonts come from.
      expect(csp).toContain(`style-src 'self' 'unsafe-inline' ${sheet?.[1]};`);
    }
    expect(csp).toContain("font-src 'self' https://fonts.gstatic.com;");
  });
});
