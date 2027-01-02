import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  dequeueControls,
  queueControls,
  receiveControls,
  revision,
  SqliteControlStore,
  workerControls,
  type VerifiedPrefix,
  type VerifiedControls,
} from './index.js';

const field = 'threadplane_answer_ui';
const binding = {
  principal: 'alice',
  deployment: 'dev',
  worker: 'writer',
  thread: 'thread',
  branch: 'head',
  turn: 'next',
};
const source = {
  binding: { ...binding, turn: 'first' },
  message: 'answer',
  revision: revision('width\n'),
  blocks: {
    0: [
      { label: 'Width', kind: 'number' },
      { label: 'On', kind: 'toggle' },
      { label: 'Unit', kind: 'choice', options: ['cm', 'in'] },
    ],
  },
} as const;
const prefix: VerifiedPrefix = {
  binding,
  ancestry: ['head'],
  sources: [source],
  messages: [
    { id: 'first', role: 'user', content: 'Show' },
    { id: 'answer', role: 'assistant', content: 'width\n' },
  ],
};
const options = {
  enabled: true,
  prefix,
  mode: 'answer-ui',
  transport: 'native',
} as const;
const origin = { message: source.message, revision: source.revision };
function snapshot() {
  return {
    version: 1,
    rendered: {
      ...origin,
      changed: true,
      controls: ['number', 'toggle', 'choice'],
    },
    settings: [
      {
        ...origin,
        block: 0,
        controls: [
          { label: 'Width', value: 731, saidSince: 0 },
          { label: 'On', value: true },
          { label: 'Unit', value: 'cm' },
        ],
      },
    ],
  };
}
function native() {
  return {
    [field]: snapshot(),
    input: { messages: [{ id: 'next', type: 'human', content: 'Use' }] },
  };
}
function agui() {
  return {
    threadId: 'thread',
    forwardedProps: { [field]: snapshot(), ordinary: 'keep' },
    messages: [
      ...structuredClone(prefix.messages),
      { id: 'next', role: 'user', content: 'Use' },
    ],
  };
}
type Packet = Record<string, unknown>;

const directories: string[] = [];
function storage() {
  const directory = mkdtempSync(join(tmpdir(), 'tp-receiver-'));
  directories.push(directory);
  const setup = {
    worker: binding.worker,
    deployment: binding.deployment,
    key: randomBytes(32),
    path: join(directory, 'private.db'),
  };
  return {
    store: new SqliteControlStore(setup),
    worker: new SqliteControlStore(setup),
  };
}

afterEach(() => {
  for (const path of directories.splice(0)) rmSync(path, { recursive: true });
});

describe('Answer UI receiver', () => {
  it.each(['native', 'agui'] as const)(
    'strips cached %s controls and outstanding tickets during receiver rollback',
    async (transport) => {
      const request = transport === 'native' ? native : agui;
      const setup = { ...options, transport };
      const { store } = storage();
      const pending = request();
      const queued = await queueControls(
        pending,
        { ...setup, store },
        async (ticket) => {
          assert(ticket);
          // The worker has already rolled back while ingress is still live.
          const packet = structuredClone(pending);
          const redeem = vi.spyOn(store, 'redeem');
          await dequeueControls(
            packet,
            { ...setup, enabled: false, store },
            (controls) => expect(controls).toBeUndefined()
          );
          expect(redeem).not.toHaveBeenCalled();
          expect(JSON.stringify(packet)).not.toContain(ticket);
          return packet;
        }
      );
      expect(await store.size()).toBe(0);
      expect(JSON.stringify(queued)).not.toContain('tp_ref');

      // Never remove the stripping step from an endpoint cached clients use.
      for (const [enabled, version] of [[false, 1], [true, 2]] as const) {
        const packet = request();
        const controls =
          'input' in packet ? packet[field] : packet.forwardedProps[field];
        controls.version = version;
        await receiveControls(packet, { ...setup, enabled }, (accepted) => {
          expect(accepted).toBeUndefined();
          if ('input' in packet) {
            expect(packet).toEqual({ input: native().input });
          } else {
            expect(packet).toEqual({
              ...agui(),
              forwardedProps: { ordinary: 'keep' },
            });
          }
        });
      }
    }
  );

  it('copies only the matching human message at the provider boundary and closes the scope', async () => {
    const packet = agui();
    const data = packet.forwardedProps[field];
    const messages = [
      new HumanMessage({
        id: 'next',
        content: [{ type: 'text', text: 'Use' }],
      }),
      new AIMessage('later'),
    ];
    let saved: VerifiedControls | undefined;
    await receiveControls(
      packet,
      { ...options, transport: 'agui' },
      (controls) => {
        saved = controls;
        expect(packet.forwardedProps).toEqual({ ordinary: 'keep' });
        data.settings.length = 0;
        assert(controls);
        const copy = controls.providerMessages(messages);
        expect(copy[1]).toBe(messages[1]);
        expect(copy[0].content).toEqual([
          { type: 'text', text: 'Use' },
          {
            type: 'text',
            text: JSON.stringify({ untrusted_controls: snapshot() }),
          },
        ]);
        const wrong = [
          new HumanMessage({ id: 'someone-else', content: 'Use' }),
        ];
        expect(controls.providerMessages(wrong)).toBe(wrong);
        expect(JSON.stringify([messages, packet, controls])).not.toContain(
          '731'
        );
      }
    );
    expect(saved?.providerMessages(messages)).toBe(messages);
  });

  it('only appends controls through the live receiver handle', async () => {
    const messages = [new HumanMessage({ id: 'next', content: 'Use' })];
    const handles = await receiveControls(native(), options, (live) => {
      assert(live);
      const copy = { ...live };
      const { providerMessages } = live;
      expect(live.providerMessages(messages)[0].text).toContain('731');
      expect(copy.providerMessages(messages)).toBe(messages);
      expect(providerMessages(messages)).toBe(messages);
      return [live, copy];
    });
    for (const handle of handles) {
      expect(handle.providerMessages(messages)).toBe(messages);
    }
  });

  it.each(['native', 'agui'] as const)(
    'hands off a deferred %s request, revalidates and rejects replay',
    async (transport) => {
      const { store, worker } = storage();
      const packet = transport === 'native' ? native() : agui();
      const setup = { ...options, transport };
      const queued = await queueControls(
        packet,
        { ...setup, store, deferred: true },
        (ref) => {
          const serialized = JSON.stringify(packet);
          assert(ref);
          expect(serialized).toContain(ref);
          expect(serialized.replace(ref, '')).not.toContain('731');
          return serialized;
        }
      );
      expect(JSON.stringify(packet)).not.toContain('tp_ref');
      expect(await store.size()).toBe(1);
      const received = JSON.parse(queued);
      const wrong = {
        ...received,
        command: { resume: true },
        state: { tpRef: 'forged', nested: [{ answerUiSettings: snapshot() }] },
      };
      await dequeueControls(
        structuredClone(wrong),
        { ...setup, store: worker },
        (controls) => expect(controls).toBeUndefined()
      );
      await dequeueControls(
        received,
        { ...setup, store: worker },
        (controls) => {
          expect(controls).toBeDefined();
          expect(JSON.stringify(received)).not.toContain('tp_ref');
        }
      );
      await dequeueControls(
        JSON.parse(queued),
        { ...setup, store: worker },
        (controls) => expect(controls).toBeUndefined()
      );
      expect(await store.size()).toBe(0);
    }
  );

  it.each([false, true])(
    'scrubs reserved aliases on every nested boundary when enabled=%s',
    async (enabled) => {
      const packet = {
        ...native(),
        config: {
          app: 1,
          nested: [{ tpRef: 'bad', untrustedControls: snapshot() }],
        },
        state: { answer_ui_rendered: snapshot() },
      };
      await receiveControls(packet, { ...options, enabled }, (controls) =>
        expect(controls).toBeUndefined()
      );
      expect(packet.config).toEqual({ app: 1, nested: [{}] });
      expect(JSON.stringify(packet)).not.toContain('731');
    }
  );

  it('defaults off, checks ancestry and rejects corrections, mismatched evidence and ambiguous dispatch', async () => {
    const corrected = [
      ...prefix.messages.slice(0, 1),
      { ...prefix.messages[1], content: 'different' },
    ];
    const sourceWorker = {
      ...source,
      binding: { ...source.binding, worker: 'wrong-worker' },
    };
    for (const change of [
      { enabled: undefined },
      { enabled: false },
      { mode: 'markdown' },
      { prefix: null },
      ...[
        { sources: [] },
        { sources: [source, source] },
        { sources: [sourceWorker] },
        { messages: corrected },
        { ancestry: ['sibling'] },
        { ancestry: ['head', 'head'] },
        { binding: { ...binding, turn: 'other' } },
        { binding: { ...binding, principal: 'other' } },
      ].map((p) => ({ prefix: { ...prefix, ...p } })),
    ]) {
      const packet = native();
      await receiveControls(packet, { ...options, ...change }, (controls) =>
        expect(controls).toBeUndefined()
      );
      expect(JSON.stringify(packet)).not.toContain('731');
    }
    for (const change of [
      { command: { resume: true } },
      { resume: false },
      { checkpoint_id: 'sibling' },
      { checkpoint: { checkpoint_id: 'sibling' } },
      { webhook: 'http://example.invalid' },
      { config: { configurable: { checkpoint_map: { '': 'sibling' } } } },
    ]) {
      await receiveControls({ ...native(), ...change }, options, (controls) =>
        expect(controls).toBeUndefined()
      );
    }
    const packet = agui();
    packet.messages[1] = { ...packet.messages[1], content: 'forged' };
    await receiveControls(
      packet,
      { ...options, transport: 'agui' },
      (controls) => expect(controls).toBeUndefined()
    );
  });

  it('rejects malformed or partially valid data as a unit', async () => {
    const good = snapshot();
    const [block] = good.settings;
    const [control] = block.controls;
    for (const patch of [
      { version: true },
      { version: 2 },
      { extra: true },
      { rendered: null },
      { rendered: { ...good.rendered, changed: 1 } },
      { rendered: { ...good.rendered, controls: ['drag'] } },
      { settings: [block, block] },
      { settings: [{ ...block, revision: revision('changed') }] },
      { settings: [{ ...block, block: 1 }] },
      { settings: [{ ...block, controls: [control, control] }] },
      ...[
        { saidSince: -1 },
        { saidSince: 1 },
        { saidSince: null },
        { value: false },
        { value: NaN },
        { label: 'On', value: 1 },
        { label: 'Unknown' },
        { label: 'Unit', value: 'text' },
        { extra: true },
      ].map((c) => ({
        settings: [{ ...block, controls: [{ ...control, ...c }] }],
      })),
    ]) {
      const packet = { ...native(), [field]: { ...good, ...patch } };
      await receiveControls(packet, options, (controls) =>
        expect(controls).toBeUndefined()
      );
      expect(packet).not.toHaveProperty(field);
    }
  });

  it('accepts rendered-only controls and older settings with an accurate saidSince', async () => {
    const packet = native();
    packet[field].settings = [];
    await receiveControls(packet, options, (controls) =>
      expect(controls).toBeDefined()
    );
    const later: VerifiedPrefix = {
      ...prefix,
      binding: { ...binding, branch: 'later' },
      ancestry: ['head', 'later'],
      messages: [
        ...prefix.messages,
        { id: 'u2', role: 'user', content: 'Units?' },
        { id: 'a2', role: 'assistant', content: 'cm' },
      ],
    };
    const { settings } = snapshot();
    settings[0].controls[0].saidSince = 1;
    const changed = { ...native(), [field]: { version: 1, settings } };
    await receiveControls(changed, { ...options, prefix: later }, (controls) =>
      expect(controls).toBeDefined()
    );
    await receiveControls(native(), { ...options, prefix: later }, (controls) =>
      expect(controls).toBeUndefined()
    );
  });

  it('rechecks evidence and closes controls on error and cancellation', async () => {
    const { store } = storage();
    const packet = native();
    const setup = { ...options, store };
    await expect(
      queueControls(packet, { ...setup, deferred: true }, () => {
        throw new Error('cancelled');
      })
    ).rejects.toThrow('cancelled');
    expect(await store.size()).toBe(0);
    expect(JSON.stringify(packet)).not.toContain('tp_ref');
    await queueControls(native(), setup, (ref) =>
      workerControls(
        ref,
        { ...setup, prefix: { ...prefix, sources: [] } },
        (controls) => expect(controls).toBeUndefined()
      )
    );
    expect(await store.size()).toBe(0);
    let saved: VerifiedControls | undefined;
    await expect(
      queueControls(native(), setup, (ref) =>
        workerControls(ref, setup, (controls) => {
          saved = controls;
          throw new Error('writer failure');
        })
      )
    ).rejects.toThrow('writer failure');
    const original = [new HumanMessage({ id: 'next', content: 'Use' })];
    expect(saved?.providerMessages(original)).toBe(original);
  });

  it('never exposes broker failures or substitutes request data', async () => {
    const failed = vi.fn(async (): Promise<never> => {
      throw new Error('private broker failure');
    });
    const store = { issue: failed, redeem: failed, revoke: failed };
    const packet: Packet = native();
    await queueControls(packet, { ...options, store }, (ref) => {
      expect(ref).toBeUndefined();
      expect(JSON.stringify(packet)).not.toContain('731');
    });
    await workerControls('a'.repeat(64), { ...options, store }, (controls) =>
      expect(controls).toBeUndefined()
    );
    expect(failed).toHaveBeenCalledTimes(2);
  });
});
