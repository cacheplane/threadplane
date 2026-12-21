import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runtimeRequiredScenario as s } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const post = read('apps/website/content/blog/2026-09-15-why-do-agent-ui-libraries-require-a-runtime.mdx')
  .split('\n---\n')
  .slice(1)
  .join('\n---\n');
const deployment = read('apps/website/content/docs/angular/langgraph/guides/deployment.mdx');
const transportTypes = read('libs/langgraph/src/runtime/transport.types.ts');
const client = read('libs/langgraph/src/runtime/create-langgraph-client.ts');
const middleware = read('libs/middleware/README.md');
const sdk = read('node_modules/@langchain/langgraph-sdk/dist/client/base.js');
const sdkRuns = read('node_modules/@langchain/langgraph-sdk/dist/client/runs/index.js');

const setup = (id: string) => {
  const found = s.setups.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found;
};

describe('runtime-required scenario', () => {
  it('the LangGraph session has no apiKey and builds its client with a null key', () => {
    const options = transportTypes.slice(
      transportTypes.indexOf('export interface LangGraphClientOptions'),
      transportTypes.indexOf('\n}\n', transportTypes.indexOf('export interface LangGraphClientOptions')),
    );
    expect(options).toContain('There is deliberately no `apiKey` option');
    expect(options).not.toMatch(/^\s+apiKey\??:/m);
    expect(options).toMatch(/^\s+defaultHeaders\?:/m);
    expect(client).toContain('apiKey: null,');
    expect(setup('direct').hops.map((hop) => hop.line).join(' ')).toContain('apiKey: null');
  });

  it("uses the deployment guide's URLs and per-user token code", () => {
    expect(deployment).toContain(`apiUrl: '${'https://your-deployment.langgraph.app'}'`);
    expect(setup('direct').code).toContain("apiUrl: 'https://your-deployment.langgraph.app'");
    expect(deployment).toContain("langgraphUrl: '/api/langgraph',");
    expect(setup('proxy').code).toContain("// '/api/langgraph'");
    expect(setup('proxy').hops[0].line).toContain('/api/langgraph/');
    const token = setup('token').code;
    for (const line of [
      'apiUrl: environment.langgraphUrl,',
      "assistantId: 'deployment-runtime',",
      'defaultHeaders: { Authorization: `Bearer ${auth.accessToken()}` },',
    ]) {
      expect(deployment).toContain(line);
      expect(token).toContain(line);
    }
    expect(deployment).toContain('that server-side layer adds the deployment credentials');
    expect(deployment).toContain('scopes threads and runs to that user');
  });

  it("names the SDK's own key header and run route", () => {
    expect(sdk).toContain('"x-api-key"');
    expect(setup('proxy').hops[1].line).toContain('x-api-key');
    expect(sdkRuns).toContain('/runs/stream');
    for (const id of ['direct', 'proxy']) expect(setup(id).hops[0].line).toContain('/runs/stream');
  });

  it("states what @threadplane/middleware does as its README does", () => {
    expect(middleware).toContain('binds client-declared tool stubs onto your model');
    expect(s.jobs.find((job) => job.job === 'Bind tools the browser runs')?.where).toContain('@threadplane/middleware');
  });

  it('tags the loop only where the design says it runs, hedged where the design is', () => {
    for (const design of s.designs) {
      const tagged = design.boxes.filter((box) => box.loop);
      expect(design.boxes[0].name).toBe('Browser');
      // A design that says "or" tags both places, and every tag says which.
      if (design.loop.includes(', or ')) {
        expect(tagged, design.title).toHaveLength(2);
        expect(tagged.map((box) => box.loop)).toEqual(['Agent loop, or forwards it', 'Agent loop, if forwarded']);
      } else {
        expect(tagged.map((box) => box.loop), design.title).toEqual(['Agent loop']);
      }
    }
    const ours = s.designs.at(-1);
    expect(ours?.boxes.every((box) => box.owner === 'yours')).toBe(true);
    expect(ours?.boxes.at(-1)?.loop).toBe('Agent loop');
  });

  it('does not pull the sister posts into its figures', () => {
    expect(readFileSync(join(__dirname, 'scenario.ts'), 'utf8')).not.toContain('import');
  });

  it('grounds why a library wants a server in our own code', () => {
    expect(post).toContain('built with `apiKey: null`');
    expect(post).toContain('`@threadplane/middleware` binds those tool stubs inside your graph');
    expect(read('deployments/ag-ui-mastra/server.mjs')).toBeTruthy();
    for (const emitter of [
      'cockpit/runtimes/aws-strands/python/src/subagent_emitter.py',
      'cockpit/runtimes/microsoft-agent-framework/python/src/subagent_emitter.py',
      'deployments/ag-ui-mastra/subagent-emitter.mjs',
    ]) {
      expect(read(emitter), emitter).toContain('SUBAGENT_STARTED');
    }
    expect(post).toContain('this part is my opinion');
  });

  it('matches the post', () => {
    expect(post).toContain('<RequestPathFigure />');
    expect(post).toContain('<CredentialHopFigure />');
    for (const { job, where } of s.jobs) {
      const cell = where.replace('@threadplane/middleware', '`@threadplane/middleware`').replace('provideAgent()', '`provideAgent()`');
      expect(post).toContain(`| ${job} | ${cell.replace('It’s', "It's")} |`);
    }
    expect(post).toContain('`apiKey: null`');
    expect(post).toContain('[deployment guide](/docs/angular/langgraph/guides/deployment#authentication)');
  });

  it('spells composed copy as whole literals', () => {
    for (const file of ['RequestPathFigure.tsx', 'CredentialHopFigure.tsx']) {
      const source = readFileSync(join(__dirname, file), 'utf8');
      const phrases = [...source.matchAll(/`([^`]*)`/g)]
        .map(([, text]) => text)
        .filter((text) => text.includes('${') && /[A-Za-z]/.test(text.replace(/\$\{[^}]*\}/g, '')));
      expect(phrases, file).toEqual([]);
    }
  });
});
