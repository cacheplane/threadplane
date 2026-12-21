import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  EventSchemas,
  MessageSchema,
  RunAgentInputSchema,
} from '@ag-ui/core/schemas';
import { describe, expect, it } from 'vitest';
import { z } from 'zod/v4';
// eslint-disable-next-line @nx/enforce-module-boundaries -- the spec runs the library's own converter
import { deriveJsonSchema } from '../../../../../../../libs/angular/chat/src/lib/client-tools/to-json-schema';
import { doors, doorsScenario as s } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const component = read(
  'cockpit/ag-ui/client-tools/angular/src/app/client-tools.component.ts'
);
const fixtures = JSON.parse(
  read('cockpit/ag-ui/client-tools/angular/e2e/fixtures/client-tools.json')
);
const post = read('apps/website/content/blog/2026-10-26-ag-ui-vs-webmcp.mdx')
  .split('\n---\n')
  .slice(1)
  .join('\n---\n');

describe('AG-UI vs WebMCP figure scenario', () => {
  it("is the client tools example's get_weather", () => {
    const { name, description, result } = s.tool;
    expect(component).toContain(
      `  ${name}: action(\n    '${description}',\n    z.object({ location: z.string() }),`
    );
    expect(component).toContain(
      `async ({ location }) => ({ location, temperatureF: ${result.temperatureF}, conditions: '${result.conditions}', humidity: ${result.humidity}, windMph: ${result.windMph} }),`
    );
    // The parameters the Angular client tools send, derived the way the
    // library derives them, and shown in the same key order.
    const derived = deriveJsonSchema(name, z.object({ location: z.string() }));
    expect(JSON.stringify(s.tool.inputSchema)).toBe(JSON.stringify(derived));
    expect(s.agUi.run.tools[0].parameters).toBe(s.tool.inputSchema);
  });

  it("follows the example's recorded conversation", () => {
    const list: {
      match: Record<string, unknown>;
      response: Record<string, unknown>;
    }[] = fixtures.fixtures ?? fixtures;
    const call = list.find(
      (f) => f.match['userMessage'] === s.question && !f.match['hasToolResult']
    );
    const answer = list.find(
      (f) => f.match['userMessage'] === s.question && f.match['hasToolResult']
    );
    expect(call?.response).toEqual({
      toolCalls: [{ name: s.tool.name, arguments: s.tool.args }],
    });
    expect(answer?.response).toEqual({ content: s.reply });
    expect(s.tool.result.location).toBe(s.tool.args.location);
  });

  it("parses with AG-UI's own schemas", () => {
    expect(RunAgentInputSchema.parse(s.agUi.run)).toEqual(s.agUi.run);
    for (const event of s.agUi.events)
      expect(EventSchemas.parse(event)).toEqual(event);
    expect(MessageSchema.parse(s.agUi.toolMessage)).toEqual(s.agUi.toolMessage);
    // The events carry the call the model made.
    expect(JSON.parse(s.agUi.events[1].delta)).toEqual(s.tool.args);
    expect(JSON.parse(s.agUi.toolMessage.content)).toEqual(s.tool.result);
  });

  it('labels the WebMCP side as a sketch', () => {
    expect(doors[1].note).toMatch(
      /^A sketch: no example in this repo runs WebMCP\./
    );
    expect(doors[0].hops.at(-1)?.says).toBe(s.reply);
  });

  it('matches the post', () => {
    expect(post).toContain('`get_weather`');
    expect(post).toContain('document.modelContext');
    expect(post).toContain('18 December 2026');
    expect(post).not.toContain('add_to_cart');
  });
});
