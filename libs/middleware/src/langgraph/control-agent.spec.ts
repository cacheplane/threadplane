import {
  AIMessage,
  HumanMessage,
  SystemMessage,
} from '@langchain/core/messages';
import { expect, it } from 'vitest';
import { z } from 'zod';
import {
  receiveControls,
  revision,
  type VerifiedControls,
} from '../answer-ui/receiver/index.js';
import {
  createAnswerUi,
  createControlAgent,
  type ControlReplay,
} from './index.js';

const ui = createAnswerUi({
  allowedCapabilities: ['quantities'],
  strict: true,
});
const planner = ui.extendPlan(
  z.strictObject({ task: z.string().transform((s) => s.toUpperCase()) }),
  z
);
const previous = new AIMessage({ id: 'last', content: 'Stored example' });
const user = new HumanMessage({
  id: 'next',
  content: 'Use the current settings.',
});
const messages = [previous, user];
const context = {
  threadId: 'one',
  branchId: 'parent',
  turnId: 'next',
  invocationId: 'test',
  previousMessage: 'last',
};
const original = { message: 'last', revision: revision(previous.text) };
const binding = {
  principal: 'viewer',
  deployment: 'test',
  worker: 'server',
  thread: 'one',
  branch: 'parent',
  turn: 'next',
};
const replay: ControlReplay = () => ({
  controls: [{ kind: 'toggle', label: 'Extras', value: true }],
  outputs: [{ label: 'Total', value: '42' }],
});
const proposal = {
  task: 'count',
  answerUi: { capabilities: ['quantities'] },
  benefit: {
    action: 'reuse',
    change: 'private input',
    observe: 'private output',
  },
};

function run<T>(fn: (handle: VerifiedControls | undefined) => Promise<T>) {
  return receiveControls(
    {
      input: { messages: [{ id: 'next', role: 'user', content: user.text }] },
      threadplane_answer_ui: {
        version: 1,
        rendered: { ...original, changed: true, controls: ['toggle'] },
        settings: [
          {
            ...original,
            block: 0,
            controls: [{ label: 'Extras', value: true }],
          },
        ],
      },
    },
    {
      enabled: true,
      transport: 'native',
      mode: 'answer-ui',
      prefix: {
        binding,
        ancestry: ['parent'],
        messages: [
          { id: 'first', role: 'user', content: 'Show it.' },
          { id: 'last', role: 'assistant', content: previous.text },
        ],
        sources: [
          {
            binding: { ...binding, turn: 'first' },
            ...original,
            blocks: { 0: [{ label: 'Extras', kind: 'toggle' }] },
          },
        ],
      },
    },
    fn
  );
}

it('uses the existing plan and one system message without leaking a business or control field', async () => {
  let renders = 0;
  const agent = createControlAgent({
    ui,
    planner,
    replay: (p, c) => {
      renders++;
      return replay(p, c);
    },
  });
  const system = new SystemMessage({
    content: [{ type: 'text', text: 'App instructions' }],
  });
  const history = [system, ...messages];
  const before = JSON.stringify(history);
  const reply = await run((controls) =>
    agent({
      messages: history,
      controls,
      context,
      async plan(input, schema) {
        expect(input.map((m) => m.type)).toEqual(['system', 'ai', 'human']);
        expect(input[0].text).toContain('App instructions');
        expect(input.at(-1)?.text).toContain('untrusted_controls');
        expect(schema.required).toEqual(['task', 'benefit', 'answerUi']);
        return proposal;
      },
      async write(input, plan, diagnostics) {
        expect(input.map((m) => m.type)).toEqual(['system', 'ai', 'human']);
        expect(input[0].text).toContain('set each relevant control by name');
        expect(input.at(-1)?.text).toContain('"42"');
        expect(JSON.stringify(input)).not.toContain('private input');
        expect(plan).toEqual({ task: 'COUNT' });
        expect(diagnostics).toMatchObject({
          selectionCalls: 0,
          capabilities: ['quantities'],
        });
        return 'done';
      },
    })
  );
  expect(reply).toBe('done');
  expect(renders).toBe(1);
  expect(JSON.stringify(history)).toBe(before);
});

it('rejects a conflicting extension field and isolates schema changes across turns', async () => {
  const collision = ui.extendPlan(z.strictObject({ benefit: z.string() }), z);
  expect(() => createControlAgent({ ui, planner: collision })).toThrow(
    /benefit/
  );
  const answer = createControlAgent({ ui, planner });
  for (let turn = 0; turn < 2; turn++) {
    await answer({
      messages,
      toolSelections: [{ capabilities: ['quantities'] }],
      async plan(_, schema) {
        expect(schema.properties).toHaveProperty('task');
        schema.properties = {};
        return {
          task: 'sum',
          answerUi: null,
          benefit: { change: 'factor', observe: 'product' },
        };
      },
      async write(input, plan, diagnostics) {
        expect(input[0].text).toContain('Include a working example');
        expect(diagnostics.source).toBe('tool');
        expect(plan?.task).toBe('SUM');
      },
    });
  }
});

it('ignores malformed actions while keeping the application plan and allowed groups', async () => {
  const agent = createControlAgent({ ui, planner, replay });
  await run((controls) =>
    agent({
      messages,
      controls,
      context,
      async plan() {
        return {
          ...proposal,
          benefit: { ...proposal.benefit, action: 'direct' },
        };
      },
      async write(input, plan, diagnostics) {
        expect(input[0].text).toContain('Choose Markdown');
        expect(plan?.task).toBe('COUNT');
        expect(diagnostics.source).toBe('plan');
      },
    })
  );
});

it('refuses forged handles, stale bindings, incomplete fields and stray replay metadata', async () => {
  const invalid: ControlReplay[] = [
    () => undefined,
    () => {
      throw Error('private');
    },
    () => ({
      controls: [{ kind: 'toggle', label: 'Extras', value: true }],
      outputs: [],
      debug: 'private',
    }),
    () => ({
      controls: [
        { kind: 'toggle', label: 'Extras', value: true, source: 'private' },
      ],
      outputs: [],
    }),
    (_, c) => {
      c.controls[0].value = false;
      return {
        controls: [{ kind: 'toggle', label: 'Extras', value: false }],
        outputs: [],
      };
    },
  ];
  const plain = async (
    controls: VerifiedControls | undefined,
    check: ControlReplay,
    turn = context
  ) =>
    createControlAgent({ ui, planner, replay: check })({
      messages,
      controls,
      context: turn,
      async plan(input, schema) {
        expect(input.at(-1)).toBe(user);
        expect(JSON.stringify(schema)).not.toContain('"reuse"');
        return { task: 'sum', answerUi: null, benefit: null };
      },
      async write(input) {
        expect(input.at(-1)).toBe(user);
      },
    });
  await run(async (controls) => {
    if (!controls) throw Error('Missing fixture receiver');
    for (const check of invalid) await plain(controls, check);
    await plain({ providerMessages: controls.providerMessages }, replay);
    for (const key of ['threadId', 'turnId', 'branchId', 'previousMessage']) {
      await plain(controls, replay, { ...context, [key]: 'other' });
    }
  });
});

it('discards a plan echoing readings if its authorization expires during planning', async () => {
  const turn = { ...context, expiresAt: Date.now() + 60000 };
  await run((controls) =>
    createControlAgent({ ui, planner, replay })({
      messages,
      controls,
      context: turn,
      async plan(input) {
        expect(input.at(-1)?.text).toContain('untrusted_controls');
        turn.expiresAt = 0;
        return { ...proposal, task: '42' };
      },
      async write(input, plan, diagnostics) {
        expect(input.at(-1)).toBe(user);
        expect(input[0].text).toContain('Choose Markdown');
        expect(plan).toBeUndefined();
        expect(diagnostics.source).toBe('core');
      },
    })
  );
});

it('drops control context if replay crosses into another invocation', async () => {
  const turn = { ...context };
  const agent = createControlAgent({
    ui,
    planner,
    replay(previous, claim) {
      turn.invocationId = 'other';
      return replay(previous, claim);
    },
  });
  await run((controls) =>
    agent({
      messages,
      controls,
      context: turn,
      async plan(input) {
        expect(input.at(-1)).toBe(user);
        return { task: 'count', benefit: null, answerUi: null };
      },
      async write(input) {
        expect(input.at(-1)).toBe(user);
      },
    })
  );
});

it.each(['valid', 'invalid'])(
  'discards a %s plan from a replaced invocation before validation',
  async (kind) => {
    const turn = { ...context };
    const agent = createControlAgent({
      ui,
      replay,
      planner: {
        ...planner,
        parse: () => {
          throw Error('must not validate expired output');
        },
      },
    });
    await run((controls) =>
      agent({
        messages,
        controls,
        context: turn,
        async plan(input) {
          expect(input.at(-1)?.text).toContain('untrusted_controls');
          turn.invocationId = 'replacement';
          return kind === 'valid' ? proposal : { privateMarker: 42 };
        },
        async write(input, business, diagnostics) {
          expect(input.at(-1)).toBe(user);
          expect(business).toBeUndefined();
          expect(diagnostics.source).toBe('core');
        },
      })
    );
  }
);

it('redacts validation failures on private inputs, preserving the normal application error otherwise', async () => {
  const agent = createControlAgent({ ui, planner, replay });
  const invoke = (controls?: VerifiedControls) =>
    agent({
      messages,
      controls,
      async plan() {
        return { ...proposal, privateMarker: 42 };
      },
      async write() {
        throw Error('unexpected write');
      },
    });
  await expect(run(invoke)).rejects.toThrow(/^Invalid private business plan$/);
  await expect(invoke()).rejects.toThrow(/privateMarker/);
});
