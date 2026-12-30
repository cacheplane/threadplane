import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { compileMessage } from '../../libs/answer-ui/src/compiler-api';
import { createRuntime } from '../../libs/answer-ui/src/runtime';
import { mergeUpdate } from '../../libs/answer-ui/src/protocol';
import { viewChange } from '../../libs/answer-ui/src/view-input';
import {
  chatSettings,
  type ControlSource,
} from '../../libs/answer-ui/src/settings';
import { authoredControls } from '../../libs/answer-ui/src/page-compiler';
import { createSettingsReporter } from '../../libs/answer-ui/src/view/settings-report';

export const digest = (value: string | number) =>
  createHash('sha256').update(String(value)).digest('hex');
export const slider = readFileSync(
  'examples/answer-ui-integration/slider.md',
  'utf8'
).trimEnd();
export const revision = digest(slider);

// Run the actual authored slider locally. No DOM, provider or classifier.
export async function capture(message: string, value: number) {
  const registered = new Set<ControlSource>();
  const hook = {
    version: 1,
    register(source: ControlSource) {
      registered.add(source);
      return () => registered.delete(source);
    },
  };
  const reply = {
    id: message,
    role: 'assistant',
    content: slider,
    delivery: { phase: 'complete', outcome: 'success', generation: message },
  };
  const { controlBinding } = chatSettings({}, hook, reply, {
    type: 'answer-ui',
    key: '0:0',
    index: 0,
    epoch: 0,
    position: 0,
    phase: 'complete',
    source: slider.split('\n').slice(1, -1).join('\n'),
  });
  assert.ok(controlBinding);
  const report = createSettingsReporter(
    () => undefined,
    () => ({ message, block: 0 }),
    authoredControls
  );
  const programs = compileMessage(slider);
  assert.equal(programs.length, 1);
  const guest = (await createRuntime()).open();
  try {
    let frame = guest.install(programs[0][0]);
    for (const program of programs[0].slice(1)) frame = guest.install(program);
    assert.ok('nodes' in frame);
    const view = frame.nodes[0];
    assert.ok(view.type === 'view');
    const slot = view.items.findIndex((item) => item.tag === 'input');
    assert.ok(slot >= 0);
    report.frame(frame, true, null, controlBinding);
    report.used();
    const edit = guest.inputMessage(frame.revision, 0, viewChange(slot, value));
    assert.ok(!('type' in edit), 'Slider rejected the test edit');
    const updated = 'indices' in edit ? mergeUpdate(frame, edit) : edit;
    report.frame(updated, true, null, controlBinding);
    const turn = { messages: [reply], mode: 'answer-ui', turnId: 'follow-up' };
    assert.equal(registered.size, 1);
    const snapshot = [...registered][0].capture(turn);
    assert.ok(snapshot?.rendered?.changed);
    const [block] = snapshot.settings;
    assert.equal(block.controls.length, 1);
    assert.ok(block.controls[0].value === value);
    assert.ok(
      JSON.stringify(updated.nodes).includes(String(2 * value)),
      'Metric did not change'
    );
    // The metric and display text never leave the client.
    assert.ok(!('shows' in block));
    return snapshot;
  } finally {
    report.release();
    guest.dispose();
  }
}
