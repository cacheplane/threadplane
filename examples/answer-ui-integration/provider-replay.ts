/** Disposable SDK replay. Only the fixture server and its journal are reachable. */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { HumanMessage } from '@langchain/core/messages';
import {
  resolveChatAimockLaunch,
  startAimock,
} from '@threadplane-internal/e2e-harness';
import { createAnswerUi } from '@threadplane/middleware/answer-ui';
import {
  answerUiMessages,
  createControlAgent,
} from '@threadplane/middleware/langgraph';
import type { JournalEntry } from 'aimock';
import OpenAI from 'openai';
import { z } from 'zod';

assert.equal(process.env.AIMOCK_MODE ?? 'replay', 'replay');
assert.deepEqual(process.argv.slice(2), []);
process.env = { AIMOCK_MODE: 'replay' };
const fixtures = resolve('examples/chat/python/scripts/provider-plans.json');
const ui = createAnswerUi();
const extension = ui.extendPlan(
  z.strictObject({ subject: z.literal('cube') }),
  z
);
const respond = createControlAgent({ ui, planner: extension });
const query = z.strictObject({ query: z.string() });
const search = { name: 'search_documents', parameters: z.toJSONSchema(query) };
type Call = { id: string; name: string; input: unknown };
type Input = {
  user: string;
  system?: string;
  tool?: { name: string; parameters: Record<string, unknown> };
  result?: { call: Call; content: string };
};
type Send = (input: Input) => Promise<string | Call>;

// Keep the SDK message and tool-result formats on their respective sides.
function openaiClient(api: OpenAI): Send {
  return async ({ user, system, tool, result }) => {
    const messages: OpenAI.ChatCompletionMessageParam[] = [];
    if (system) messages.push({ role: 'system', content: system });
    messages.push({ role: 'user', content: user });
    if (result) {
      const { id, name, input } = result.call;
      const fn = { name, arguments: JSON.stringify(input) };
      messages.push(
        {
          role: 'assistant',
          tool_calls: [{ type: 'function', id, function: fn }],
        },
        { role: 'tool', tool_call_id: id, content: result.content }
      );
    }
    const response = await api.chat.completions.create({
      model: 'gpt-6.2-sol',
      messages,
      tools: tool && [{ type: 'function', function: tool }],
      tool_choice:
        tool?.name === 'Plan'
          ? { type: 'function', function: { name: tool.name } }
          : undefined,
    });
    const { content, tool_calls } = response.choices[0].message;
    if (!tool_calls?.length) return content ?? '';
    assert.equal(tool_calls.length, 1);
    const [call] = tool_calls;
    assert.equal(call.type, 'function');
    return {
      id: call.id,
      name: call.function.name,
      input: JSON.parse(call.function.arguments),
    };
  };
}

function anthropicClient(api: Anthropic): Send {
  return async ({ user, system, tool, result }) => {
    const messages: Anthropic.MessageParam[] = [
      { role: 'user', content: user },
    ];
    if (result) {
      const { call, content } = result;
      messages.push(
        { role: 'assistant', content: [{ type: 'tool_use', ...call }] },
        {
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: call.id, content }],
        }
      );
    }
    const { content } = await api.messages.create({
      model: 'claude-haiku-5-5',
      max_tokens: 512,
      messages,
      system,
      tools: tool && [
        {
          name: tool.name,
          input_schema: { ...tool.parameters, type: 'object' },
        },
      ],
      tool_choice:
        tool?.name === 'Plan' ? { type: 'tool', name: tool.name } : undefined,
    });
    assert.equal(content.length, 1);
    const [block] = content;
    if (block.type === 'text') return block.text;
    assert.equal(block.type, 'tool_use');
    return { id: block.id, name: block.name, input: block.input };
  };
}

function writer(user: string, prepared = ui.prepare()) {
  const messages = [new HumanMessage(user)];
  const [system, question] = answerUiMessages({ messages, prepared });
  assert.equal(system.type, 'system');
  assert.equal(system.text, prepared.instructions);
  assert.equal(question, messages[0]);
  return { system: system.text, user: question.text };
}

async function exercise(send: Send) {
  for (const [valid, user, question] of [
    [true, 'Plan how to show a cube section.', 'Show a cube section.'],
    [
      false,
      'Plan how to count the faces of a cube.',
      'How many faces does a cube have? Just the number.',
    ],
  ] as const) {
    const answer = await respond({
      messages: [new HumanMessage(question)],
      async plan(input, schema) {
        assert.equal(input.at(-1)?.text, question);
        const call = await send({
          user,
          system: input[0].text,
          tool: { name: 'Plan', parameters: schema },
        });
        assert.ok(typeof call !== 'string' && call.id && call.name === 'Plan');
        return call.input;
      },
      async write(input, business, diagnostics) {
        assert.deepEqual(business, { subject: 'cube' });
        assert.equal(diagnostics.selectionCalls, 0);
        assert.equal(diagnostics.source, valid ? 'plan' : 'core');
        assert.deepEqual(diagnostics.capabilities, valid ? ['geometry'] : []);
        assert.deepEqual(diagnostics.rejections, valid ? [] : ['malformed']);
        assert.equal(
          input[0].text.includes('Include a working example'),
          valid
        );
        return send({ system: input[0].text, user: input[1].text });
      },
    });
    assert.ok(typeof answer === 'string');
    if (valid)
      assert.match(answer, /^```answer-ui-v1[\s\S]*<slice offset=\{1\.5\}/);
    else assert.equal(answer, '6');
  }
  const request = {
    ...writer('cite your sources on angular signals'),
    tool: search,
  };
  const call = await send(request);
  assert.ok(typeof call !== 'string' && call.id && call.name === search.name);
  assert.match(query.parse(call.input).query, /angular signals/i);
  const hit = { id: 'ng-signals-overview', title: 'Signals — Angular guide' };
  const result = { call, content: JSON.stringify([hit]) };
  const reply = await send({ ...request, result });
  assert.ok(typeof reply === 'string' && reply.includes(`[^${hit.id}]`));
  return call.id;
}

async function verify(provider: 'openai' | 'anthropic') {
  const launch = resolveChatAimockLaunch(fixtures, provider);
  assert.equal(launch.startOptions.mode, 'replay');
  const server = await startAimock(launch.startOptions);
  const original = globalThis.fetch;
  try {
    // The harness validates both base URLs against its loopback listener.
    process.env = launch.backendEnv(server, { AIMOCK_MODE: 'replay' });
    const path =
      provider === 'openai' ? '/v1/chat/completions' : '/v1/messages';
    const journal = server.url + '/__aimock/journal';
    globalThis.fetch = (input, init) => {
      const request = new Request(input, init);
      assert.ok(
        (request.method === 'POST' && request.url === server.url + path) ||
          (request.method === 'GET' && request.url === journal)
      );
      return original(request, { redirect: 'error' });
    };
    const options = {
      apiKey: 'test-not-used',
      maxRetries: 0,
      timeout: 5000,
      fetch: globalThis.fetch,
    };
    const send =
      provider === 'openai'
        ? openaiClient(new OpenAI({ ...options, baseURL: server.baseUrl }))
        : anthropicClient(new Anthropic({ ...options, baseURL: server.url }));
    const id = await exercise(send);
    const res = await fetch(journal);
    assert.equal(res.status, 200);
    const entries: JournalEntry[] = await res.json();
    assert.equal(entries.length, 6);
    for (const [index, entry] of entries.entries()) {
      const { response, body } = entry;
      assert.equal(entry.path, path);
      assert.equal(response.status, 200);
      assert.ok(body && response.fixture && !response.interrupted);
      assert.equal(response.source ?? 'fixture', 'fixture');
      const request = JSON.stringify(body);
      const planning = index === 0 || index === 2;
      assert.doesNotMatch(
        request,
        /untrusted_controls|threadplane_answer_ui|test-not-used|answer_ui_settings/
      );
      assert.equal(request.includes('answerUi'), planning);
      assert.equal(request.includes('"benefit"'), planning);
      assert.equal(request.includes(search.name), index >= 4);
      assert.equal(request.includes('slice: {offset?:N}'), index === 1);
      assert.equal(
        request.includes('Respond in Markdown. Answer the exact question.'),
        !planning
      );
      if (index === 5) {
        const assistant = body.messages.at(-2);
        const result = body.messages.at(-1);
        assert.equal(assistant?.tool_calls?.[0].id, id);
        assert.equal(result?.role, 'tool');
        assert.equal(result?.tool_call_id, id);
        assert.match(JSON.stringify(result?.content), /ng-signals-overview/);
      }
    }
    console.log(
      provider + ' TypeScript SDK replay passed, 6 fixture requests.'
    );
  } finally {
    globalThis.fetch = original;
    await server.stop();
  }
}

verify('openai').then(() => verify('anthropic'));
