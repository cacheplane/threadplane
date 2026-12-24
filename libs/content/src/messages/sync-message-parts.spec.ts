import { describe, expect, it, vi } from 'vitest';
import {
  completeDelivery,
  type AgentSnapshot,
  type Message,
} from '@threadplane/core';
// The tracker is imported statically here and handed to the projector. Nothing
// in this file awaits a load: each spec file has its own module graph.
import { createMessageParts } from '../message-parts/index.js';
import { createMessageContent } from './index.js';

const text =
  'Before\n\n```threadplane-ui-v1\nreturn 1;\n```\n\nAfter';
const message = (id: string, content: string): Message =>
  Object.freeze({
    id,
    role: 'assistant',
    content,
    delivery: completeDelivery('g1', 'success'),
  });
const snapshot = (messages: readonly Message[]): AgentSnapshot =>
  Object.freeze({
    status: 'idle',
    messages: Object.freeze([...messages]),
    toolCalls: Object.freeze([]),
  });

describe('a projector that is handed the parts tracker', () => {
  it('projects the blocks of an authorized message in one synchronous call', async () => {
    const content = createMessageContent({
      interactive: () => true,
      parts: createMessageParts,
    });
    const changed = vi.fn();
    content.subscribe?.(changed);
    const rows = content.project(snapshot([message('a', text)]));
    expect(rows[0].presentation.parts.map((part) => part.key)).toEqual([
      'md:0',
      '0:0',
      'md:1',
    ]);
    expect(rows[0].presentation.copyText).toBe('Before\n\nAfter');
    // Nothing is loaded, so nothing arrives later and the rows never change.
    await vi.dynamicImportSettled();
    await Promise.resolve();
    expect(changed).not.toHaveBeenCalled();
    expect(content.project(snapshot([message('a', text)]))[0].presentation).toBe(
      rows[0].presentation
    );
    content.dispose();
  });

  it('still asks the application: a refused message keeps its code block', () => {
    const content = createMessageContent({
      interactive: () => false,
      parts: createMessageParts,
    });
    const [row] = content.project(snapshot([message('a', text)]));
    expect(row.presentation.parts.map((part) => part.key)).toEqual(['md:0']);
    expect(row.presentation.copyText).toBe(text);
    content.dispose();
  });
});
