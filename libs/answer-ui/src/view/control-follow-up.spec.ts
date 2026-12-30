// @vitest-environment jsdom
import { assert, expect, test } from 'vitest';
import type { Frame } from '../api';
import { compileAnswerUi } from '../compiler-api';
import { messageInstructions } from '../../eval/legacy/index';
import { createRuntime } from '../runtime';
import { chatSettings, createAnswerUiSettings, type ControlSource } from '../settings';
import { authoredControls } from '../page-compiler';
import { createAnswerUiView } from './dom';
import { createSettingsReporter } from './settings-report';

test('a guest can only share typed values with literal names and options after a successful edit', async () => {
  const source = `function Answer() {
    const [width, setWidth] = useState(240)
    const [open, setOpen] = useState(true)
    const [mode, setMode] = useState(0)
    return <stack>
      <input type="range" label="Panel width" min={0} max={1000} value={width} onChange={setWidth} />
      <input type="checkbox" label="Open" checked={open} onChange={setOpen} />
      <choice label="Mode" options={["Fit","Fill"]} value={mode} onChange={setMode} />
      <text>{"PRIVATE " + width}</text>
    </stack>
  }`;
  const message = {
    id: 'a', role: 'assistant', content: '```answer-ui-v1\n' + source + '\n```',
    delivery: { phase: 'complete', outcome: 'success', generation: 'g' },
  };
  const turn = { messages: [message], mode: 'answer-ui', turnId: 'u' };
  let controls: ControlSource | undefined;
  const { controlBinding } = chatSettings({}, {
    version: 1,
    register(value: ControlSource) {
      controls = value;
      return () => { controls = undefined; };
    },
  }, message, { type: 'answer-ui', phase: 'complete', position: 0, key: '0:0', epoch: 0, index: 0, source });
  const reporter = createSettingsReporter(() => undefined, () => undefined, authoredControls);
  const guest = (await createRuntime()).open();
  const host = document.createElement('div');
  const view = createAnswerUiView(host);
  const read = () => controls?.capture(turn);
  try {
    const first = compileAnswerUi(':::jsx\n' + source + '\n:::').map(p => guest.install(p)).at(-1);
    assert.isDefined(first);
    function draw(frame: Frame) {
      reporter.frame(frame, true, null, controlBinding);
      view.render(frame, (node, code) => {
        assert.isNumber(code);
        reporter.used();
        draw(guest.input(frame.revision, node, code));
      });
    }
    reporter.frame(first, false, null, controlBinding);
    expect(read()).toBeUndefined();
    draw(first);
    expect(read()?.rendered?.controls).toEqual(['number', 'toggle', 'choice']);
    expect(read()?.settings).toEqual([]);
    const input = host.querySelector('input');
    assert.isNotNull(input);
    input.value = '731';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(host.textContent).toContain('PRIVATE 731');
    expect(read()?.settings).toEqual([{
      message: 'a', block: 0, controls: [
        { label: 'Panel width', value: 731, saidSince: 0 },
        { label: 'Open', value: true },
        { label: 'Mode', value: 'Fit' },
      ],
    }]);
    expect(JSON.stringify(read())).not.toMatch(/PRIVATE|shows|source|function/);
  } finally {
    reporter.release();
    view.destroy();
    guest.dispose();
  }
});

test('reading a live slider changes the next instructions without copying its value', async () => {
  const programs = compileAnswerUi(`:::jsx
function Answer() {
  const [width, setWidth] = useState(240)
  return <stack>
    <input type="range" label="Panel width" min={0} max={1000} value={width} disabled={width === 0} onChange={setWidth} />
    <text>{width * 2 + " px"}</text>
  </stack>
}
:::`);
  const guest = (await createRuntime()).open();
  const host = document.createElement('div');
  const view = createAnswerUiView(host);
  const settings = createAnswerUiSettings();
  const block = createSettingsReporter(() => settings, () => ({ message: 'a', block: 0 }));
  const messages = [{ id: 'u', role: 'user' }, { id: 'a', role: 'assistant' }];
  const rendered = () => settings.rendered?.({ messages });
  const questions = ['How does the layout work?', 'And now?'];
  const instructions = () => {
    const previousMessage = messages.at(-1)?.id;
    return messageInstructions(questions, {
      previousBlock: previousMessage === 'a', previousMessage, rendered: rendered(),
    });
  };
  try {
    const first = programs.map((p) => guest.install(p)).at(-1);
    assert.isDefined(first);
    function draw(frame: Frame) {
      block.frame(frame);
      view.render(frame, (node, code) => {
        assert.isNumber(code);
        block.used();
        draw(guest.input(frame.revision, node, code));
      });
    }
    draw(first);
    const slider = host.querySelector('input');
    assert.isNotNull(slider);
    const move = (width: number) => {
      slider.value = String(width);
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    };
    expect(rendered()).toEqual({ message: 'a', controls: ['number'], changed: false });
    expect(instructions()).toContain('answer-ui-v1');
    move(731);
    expect(host.textContent).toContain('1462 px');
    expect(rendered()).toEqual({ message: 'a', controls: ['number'], changed: true });
    expect(instructions()).not.toMatch(/answer-ui-v1|Panel width|731|1462/);
    expect(settings.read({ messages })[0].controls).toEqual([
      { label: 'Panel width', value: 731, saidSince: 0 },
    ]);

    messages.push({ id: 'u2', role: 'user' }, { id: 'b', role: 'assistant' });
    expect(rendered()).toBeUndefined();
    expect(instructions()).toContain('answer-ui-v1');
    expect(settings.read({ messages })[0].controls[0].saidSince).toBe(1);
    move(0);
    expect(slider.disabled).toBe(true);
    expect(settings.rendered?.({ messages, target: 'u2' })).toBeUndefined();
  } finally {
    block.release();
    view.destroy();
    guest.dispose();
  }
});
