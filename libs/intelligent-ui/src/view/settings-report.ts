import type { AnswerNode, Frame } from '../api.js';
import type {
  AnswerBlockSettings,
  AnswerControl,
  AnswerSettings,
} from '../settings.js';

// A block may hold far more than a message should carry.
const CONTROLS = 24;
const LINES = 24;
const TEXT = 160;

// Half of a surrogate pair, from the model or from the cut, is not valid JSON
// text to every server. One would fail the whole message.
const clip = (text: string) =>
  (text.length > TEXT ? text.slice(0, TEXT - 1) + '…' : text).replace(
    /\p{Surrogate}/gu,
    '\uFFFD'
  );

/** The controls and text of one frame, as a person reads them. */
export function describeFrame(
  frame: Frame
): Pick<AnswerBlockSettings, 'controls' | 'shows'> {
  const controls: AnswerControl[] = [];
  const shows: string[] = [];
  const control = (
    label: string | undefined,
    value: AnswerControl['value']
  ) => {
    if (controls.length < CONTROLS)
      controls.push({
        label: clip(label || `Control ${controls.length + 1}`),
        value: typeof value === 'string' ? clip(value) : value,
      });
  };
  const show = (text: string | undefined) => {
    if (text?.trim() && shows.length < LINES) shows.push(clip(text));
  };
  function read(node: AnswerNode) {
    switch (node.type) {
      case 'view':
        for (const item of node.items) {
          if (item.tag === 'input')
            control(
              item.label,
              item.type === 'checkbox' ? !!item.checked : item.value ?? 0
            );
          else if (item.tag === 'button') {
            // Only a button that stays pressed holds a setting.
            if (item.pressed !== undefined)
              control(item.text || item.label, item.pressed);
          } else show(item.text);
        }
        break;
      case 'slider':
        control(node.label, node.value);
        break;
      case 'toggle':
        control(node.label, node.value === 1);
        break;
      case 'select':
        control(node.label, node.options[node.value] ?? '');
        break;
      case 'metric':
        show(`${node.label}: ${node.value}`);
        break;
      case 'table':
        for (const [name, value] of node.rows) show(`${name}: ${value}`);
        break;
      case 'text':
        show(node.value);
        break;
    }
  }
  frame.nodes.forEach(read);
  return { controls, shows };
}

/**
 * One mounted block's side of `AnswerSettings`. It is listed from its first
 * use until it starts over, fails or leaves the page.
 */
export function createSettingsReporter(
  settings: () => AnswerSettings | undefined,
  where: () =>
    | { readonly message: string | undefined; readonly block: number }
    | undefined
) {
  let frame: Frame | null = null;
  let forget: (() => void) | undefined;
  function drop() {
    forget?.();
    forget = undefined;
  }
  const read = (): AnswerBlockSettings | undefined => {
    const at = where();
    if (!frame || at?.message === undefined) return undefined;
    return { message: at.message, block: at.block, ...describeFrame(frame) };
  };
  return {
    /** The frame on screen, or null when no controls are. */
    frame(next: Frame | null) {
      frame = next;
      if (!next) drop();
    },
    used() {
      if (!frame) return;
      drop();
      forget = settings()?.track(read);
    },
    release: drop,
  };
}
