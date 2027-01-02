import {
  AIMessage,
  type BaseMessage,
  HumanMessage,
  SystemMessage,
} from '@langchain/core/messages';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import {
  receiveControls,
  revision,
  type VerifiedControls,
} from '../answer-ui/receiver/index.js';
import {
  createAnswerUi,
  createControlAgent,
  type AnswerUiContext,
  type ControlAgentDiagnostics,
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
const previous = new AIMessage({
  id: 'last',
  content: 'Stored example\r\n π  \n',
});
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
        expectTypeOf(diagnostics).toEqualTypeOf<ControlAgentDiagnostics>();
        expect(diagnostics).toMatchObject({
          selectionCalls: 0,
          capabilities: ['quantities'],
        });
        expect(diagnostics.presentation).toEqual({
          suggestedAction: 'reuse',
          controlContext: 'verified',
        });
        expect(Object.isFrozen(diagnostics)).toBe(true);
        expect(Object.isFrozen(diagnostics.presentation)).toBe(true);
        expect(Object.keys(diagnostics).sort()).toEqual(
          [...Object.keys(ui.prepare().diagnostics), 'presentation'].sort()
        );
        expect(JSON.stringify(diagnostics)).not.toMatch(
          /private|Extras|Total|"42"|viewer|parent/
        );
        return 'done';
      },
    })
  );
  expect(reply).toBe('done');
  expect(renders).toBe(1);
  expect(JSON.stringify(history)).toBe(before);
});

const followUp = {
  capabilities: ['quantities'],
  intent: { goals: ['compare'], followUp: 'inspect' },
};

async function planFollowUp(options: {
  history?: typeof messages;
  turn?: AnswerUiContext;
  selection?: unknown;
  duringPlan?: () => void;
  controls?: VerifiedControls;
  toolSelections?: unknown[];
}) {
  const {
    history = messages,
    turn,
    selection = followUp,
    controls,
    toolSelections,
  } = options;
  const ui = createAnswerUi({ intent: true });
  const planner = ui.extendPlan(z.strictObject({ task: z.string() }), z);
  const calls: string[] = [];
  const seen: string[] = [];
  const agent = createControlAgent({
    ui,
    planner,
    replay(previous, claim) {
      seen.push(previous.content);
      return replay(previous, claim);
    },
  });
  let planned: HumanMessage['content'] | undefined;
  const result = await agent({
    messages: history,
    context: turn,
    controls,
    toolSelections,
    async plan(input, schema) {
      calls.push('plan');
      planned = input.at(-1)?.content;
      expect(JSON.stringify(schema)).not.toContain('"binding"');
      options.duringPlan?.();
      return { ...proposal, answerUi: selection };
    },
    async write(input, business, diagnostics) {
      calls.push('write');
      return {
        written: input.at(-1)?.content,
        instructions: input[0].text,
        business,
        diagnostics,
      };
    },
  });
  expect(calls).toEqual(['plan', 'write']);
  return { ...result, planned, seen };
}

it('binds the parsed follow-up to the current host turn with or without controls', async () => {
  await run(async (live) => {
    for (const controls of [undefined, live]) {
      const { instructions, diagnostics, business } = await planFollowUp({
        turn: context,
        controls,
      });
      expect(instructions).toContain('"followUp":"inspect"');
      expect(instructions).not.toContain('"invocationId"');
      expect(diagnostics.rejections).toEqual([]);
      expect(diagnostics.selectionCalls).toBe(0);
      expect(diagnostics.presentation.controlContext).toBe(
        controls ? 'verified' : 'absent'
      );
      expect(business).toEqual({ task: 'count' });
      expect(followUp).not.toHaveProperty('binding');
    }
  });
});

it('retains other intent but requires the exact current AI and human IDs for follow-up', async () => {
  const moved = { ...context };
  const old = { ...context, previousMessage: 'old' };
  for (const options of [
    {},
    { turn: old },
    { turn: { ...context, turnId: 'other' } },
    {
      turn: context,
      history: [new HumanMessage({ id: 'last', content: 'x' }), user],
    },
    {
      turn: context,
      history: [previous, new AIMessage({ id: 'next', content: 'x' })],
    },
    {
      turn: moved,
      duringPlan: () => {
        moved.invocationId = 'other';
      },
    },
    {
      turn: context,
      selection: null,
      toolSelections: [{ ...followUp, binding: old }],
    },
  ]) {
    const { diagnostics, instructions } = await planFollowUp(options);
    expect(diagnostics.rejections).toContain('stale-follow-up');
    expect(instructions).not.toContain('"followUp"');
    expect(instructions).toContain('"goals":["compare"]');
  }
});

it('rejects accessor-based intent without reading private fields', async () => {
  let reads = 0;
  const unexpected = () => {
    reads++;
    throw Error('Private request data');
  };
  await run(async (controls) => {
    for (const selection of [
      {
        extra: true,
        get intent() {
          return unexpected();
        },
      },
      {
        get intent() {
          return unexpected();
        },
      },
      {
        intent: {
          get followUp() {
            return unexpected();
          },
        },
      },
    ]) {
      const { diagnostics } = await planFollowUp({
        turn: context,
        controls,
        selection,
      });
      expect(diagnostics.rejections).toEqual(['malformed']);
    }
  });
  expect(reads).toBe(0);
});

it('keeps forged bindings and malformed model selections invalid', async () => {
  for (const selection of [
    { ...followUp, binding: context },
    { ...followUp, extra: true },
    {
      ...followUp,
      get extra() {
        throw Error('Unexpected access to a malformed selection');
      },
    },
    false,
  ]) {
    const { instructions, diagnostics } = await planFollowUp({
      turn: context,
      selection,
    });
    expect(diagnostics.rejections).toEqual(['malformed']);
    expect(instructions).not.toContain('"followUp"');
  }
});

const part = (text: string) => ({ type: 'text' as const, text });

function blockHistory(slot = 'both') {
  return [
    slot === 'user'
      ? previous
      : new AIMessage({ id: 'last', content: [part(previous.text)] }),
    slot === 'assistant'
      ? user
      : new HumanMessage({ id: 'next', content: [part(user.text)] }),
  ];
}

it.each(['assistant', 'user', 'both'])(
  'replays exact Markdown and sends a flat private copy with %s text blocks',
  async (slot) => {
    const history = blockHistory(slot);
    const before = JSON.stringify(history);
    const result = await run((controls) =>
      planFollowUp({ history, controls, turn: context })
    );
    expect(result.seen).toEqual([previous.text]);
    expect(result.diagnostics.presentation.controlContext).toBe('verified');
    for (const content of [result.planned, result.written]) {
      expect(content).toEqual([
        part(user.text),
        part(expect.stringContaining('untrusted_controls')),
      ]);
    }
    expect(JSON.stringify(history)).toBe(before);
  }
);

it.each([0, 1])(
  'rejects ambiguous or non-text content in slot %i before replay',
  async (slot) => {
    const block = part(messages[slot].text);
    const image = { type: 'image_url' as const, image_url: 'image' };
    const invalid = [
      [],
      [image],
      [block, image],
      [block, part('')],
      [{ ...block, data: 'other' }],
    ];
    if (slot === 0) invalid.push([part(previous.text.trim())]);
    await run(async (controls) => {
      for (const content of invalid) {
        const history = blockHistory();
        history[slot].content = content;
        const result = await planFollowUp({ history, controls });
        expect(result.seen).toEqual([]);
        expect(result.planned).toEqual(history[1].content);
        expect(result.written).toEqual(history[1].content);
        expect(result.diagnostics.presentation.controlContext).toBe('fallback');
      }
    });
  }
);

it.each([0, 1])(
  'rechecks the text block in slot %i after planning',
  async (slot) => {
    const history = blockHistory();
    const result = await run((controls) =>
      planFollowUp({
        history,
        controls,
        turn: context,
        duringPlan() {
          const content = history[slot].content;
          if (Array.isArray(content))
            Object.assign(content[0], { text: 'changed' });
        },
      })
    );
    expect(JSON.stringify(result.planned)).toContain('untrusted_controls');
    expect(result.written).toEqual(history[1].content);
    expect(result.business).toBeUndefined();
    expect(result.diagnostics.presentation.controlContext).toBe('fallback');
  }
);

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
        expect(diagnostics.presentation).toEqual({
          suggestedAction: 'example',
          controlContext: 'absent',
        });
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
        expect(diagnostics.presentation).toEqual({
          suggestedAction: null,
          controlContext: 'verified',
        });
      },
    })
  );
});

it.each(['inherited', 'accessor'])(
  'ignores an %s benefit without reading it or dropping the business plan',
  async (kind) => {
    const agent = createControlAgent({ ui, planner, replay });
    const raw = Object.assign(Object.create({ benefit: proposal.benefit }), {
      task: proposal.task,
      answerUi: proposal.answerUi,
    });
    if (kind === 'accessor') {
      Object.defineProperty(raw, 'benefit', {
        enumerable: true,
        get() {
          throw Error('private 42');
        },
      });
    }
    await run((controls) =>
      agent({
        messages,
        controls,
        async plan() {
          return raw;
        },
        async write(input, business, diagnostics) {
          expect(business).toEqual({ task: 'COUNT' });
          expect(input[0].text).toContain('Choose Markdown');
          expect(diagnostics.presentation.suggestedAction).toBeNull();
          expect(diagnostics.capabilities).toEqual(['quantities']);
        },
      })
    );
  }
);

it('redacts errors while copying a private business plan', async () => {
  const agent = createControlAgent({ ui, planner, replay });
  await expect(
    run((controls) =>
      agent({
        messages,
        controls,
        async plan() {
          return {
            ...proposal,
            get task() {
              throw Error('private 42');
            },
          };
        },
        async write() {
          throw Error('unexpected write');
        },
      })
    )
  ).rejects.toThrow(/^Invalid private business plan$/);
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
      async write(input, _plan, diagnostics) {
        expect(input.at(-1)).toBe(user);
        expect(diagnostics.presentation).toEqual({
          suggestedAction: null,
          controlContext: 'fallback',
        });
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

it.each(['planning', 'preparation'])(
  'discards a plan echoing readings if authorization expires during %s',
  async (phase) => {
    const turn = { ...context, expiresAt: Date.now() + 60000 };
    const agent = createControlAgent({
      ui: {
        ...ui,
        prepare(input) {
          const prepared = ui.prepare(input);
          if (input && phase === 'preparation') turn.expiresAt = 0;
          return prepared;
        },
      },
      planner,
      replay,
    });
    await run((controls) =>
      agent({
        messages,
        controls,
        context: turn,
        async plan(input) {
          expect(input.at(-1)?.text).toContain('untrusted_controls');
          if (phase === 'planning') turn.expiresAt = 0;
          return { ...proposal, task: '42' };
        },
        async write(input, plan, diagnostics) {
          expect(input.at(-1)).toBe(user);
          expect(input[0].text).toContain('Choose Markdown');
          expect(plan).toBeUndefined();
          expect(diagnostics.source).toBe('core');
          expect(diagnostics.presentation).toEqual({
            suggestedAction: null,
            controlContext: 'fallback',
          });
        },
      })
    );
  }
);

it('reports the ordinary suggestion independently of unavailable replay', async () => {
  const agent = createControlAgent({ ui, planner });
  await run((controls) =>
    agent({
      messages,
      controls,
      async plan() {
        return {
          ...proposal,
          benefit: { change: 'private input', observe: 'private output' },
        };
      },
      async write(input, _plan, diagnostics) {
        expect(input.at(-1)).toBe(user);
        expect(diagnostics.presentation).toEqual({
          suggestedAction: 'example',
          controlContext: 'fallback',
        });
      },
    })
  );
  expect(ui.prepare().diagnostics).not.toHaveProperty('presentation');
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

describe.each(['planner', 'writer'])('%s provider errors', (stage) => {
  const invoke = (
    fail: (input: BaseMessage[]) => Promise<never>,
    controls?: VerifiedControls,
    renderer?: ControlReplay
  ) =>
    createControlAgent({ ui, planner, replay: renderer })({
      messages,
      controls,
      plan: stage === 'planner' ? fail : async () => proposal,
      write: fail,
    });

  it.each(['throw', 'reject', 'abort', 'throwing accessor'])(
    'redacts the private request and cause on %s',
    async (mode) => {
      let body = '';
      const fail = (input: BaseMessage[]) => {
        body = input.at(-1)?.text ?? '';
        const error = new Error(body, { cause: input });
        if (mode === 'throw') throw error;
        if (mode === 'abort') error.name = 'AbortError';
        if (mode === 'throwing accessor') {
          Object.defineProperty(error, 'name', {
            get() {
              throw new Error(body);
            },
          });
        }
        return Promise.reject(error);
      };
      const failure = await run((controls) =>
        invoke(fail, controls, replay)
      ).catch((error: Error) => error);
      expect(body).toContain('untrusted_controls');
      expect(failure.name).toBe(mode === 'abort' ? 'AbortError' : 'Error');
      expect(failure.message).toBe(`Private ${stage} failed`);
      expect(failure.cause).toBeUndefined();
      expect(failure.stack).not.toContain('untrusted_controls');
    }
  );

  it('preserves the original error without projected controls', async () => {
    const error = new Error('ordinary provider error');
    const fail = async () => {
      throw error;
    };
    await expect(invoke(fail)).rejects.toBe(error);
    await expect(run((controls) => invoke(fail, controls))).rejects.toBe(error);
  });
});
