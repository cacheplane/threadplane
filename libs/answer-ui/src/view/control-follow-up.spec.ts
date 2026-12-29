// @vitest-environment jsdom
import { assert, expect, test } from 'vitest';
import type { Frame } from '../api';
import { compileAnswerUi, messageInstructions } from '../compiler-api';
import { createRuntime } from '../runtime';
import { createAnswerUiSettings } from '../settings';
import { createAnswerUiView } from './dom';
import { createSettingsReporter } from './settings-report';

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
