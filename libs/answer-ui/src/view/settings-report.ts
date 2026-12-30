import type { AnswerUiNode, Frame, InputRejection } from '../api.js';
import { authoredControlsFor } from '../part-feed.js';
import { createControlReporter, privateFrame, renderedControls } from '../rendered-controls.js';
import type {
  AnswerUiBlockSettings,
  AnswerUiControl,
  AnswerUiSettings,
  ControlBinding,
} from '../settings.js';
import { markOf, rowMarks, rowsOf } from './part.js';
import { isPart, partLines, partSettings } from './parts.js';
import { newResults } from './results.js';
import { toneName } from './sign.js';
import { timeText } from './text.js';
import { drawingOf, placeNote } from './travel.js';

// A block may hold far more than a message should carry.
const CONTROLS = 24;
const LINES = 24;
// A listing or a graph says itself in many lines. A few say what it is.
const PART = 6;
const TEXT = 160;
// What a person typed is their own words, such as a list, and not a label.
const TYPED = 500;

// Everything on one line, in the order it reads.
const breaks = /[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]+/gu;

// Half of a surrogate pair, from the model or from the cut, is not valid JSON
// text to every server. One would fail the whole message.
const clip = (text: string, most = TEXT) => {
  // Nobody can see soft hyphens, zero-width characters, direction marks, tags
  // or the variation selectors from U+E0100. The two joiners and U+FE0F stay,
  // for the scripts and emoji that need them.
  text = text.replace(
    /[\u{e0100}-\u{e01ef}\u00ad\u061c\u200b\u200e\u200f\u2060-\u2064\u206a-\u206f\ufeff\u{e0000}-\u{e007f}]+/gu,
    ''
  );
  return (text.length > most ? text.slice(0, most - 1) + '…' : text)
    .replace(/\p{Surrogate}/gu, '\uFFFD')
    .replace(breaks, ' ');
};

/** The controls and text of one frame, as a person reads them. */
export function describeFrame(
  frame: Frame,
  tables?: string[]
): Pick<AnswerUiBlockSettings, 'controls' | 'shows'> {
  const controls: AnswerUiControl[] = [];
  const shows: string[] = [];
  const control = (
    label: string | undefined,
    value: AnswerUiControl['value'],
    most?: number
  ) => {
    if (controls.length < CONTROLS)
      controls.push({
        label: clip(label || `Control ${controls.length + 1}`),
        value: typeof value === 'string' ? clip(value, most) : value,
      });
  };
  const show = (text: string | undefined) => {
    if (text?.trim() && shows.length < LINES) shows.push(clip(text));
  };
  const showRow = (text: string) => {
    if (tables && tables.length < LINES) tables.push(clip(text));
    show(text);
  };
  function read(node: AnswerUiNode) {
    switch (node.type) {
      case 'view': {
        let read = -1;
        for (const [at, item] of node.items.entries()) {
          // Said already, as the name of the card it is on.
          if (at <= read) continue;
          if (item.type === 'text') control(item.label, item.text ?? '', TYPED);
          else if (item.type === 'time')
            control(item.label, timeText(item.value));
          else if (item.tag === 'input')
            control(
              item.label,
              item.type === 'checkbox' ? !!item.checked : item.value ?? 0
            );
          else if (item.tag === 'select' || item.tag === 'choice')
            control(item.label, item.options?.[item.value ?? 0] ?? 'none');
          else if (item.tag === 'chart' && item.change)
            control(item.label, item.series?.[0][1].join(', ') ?? '');
          else if (isPart(item)) {
            // What a person set in it, and a few lines of what it shows.
            for (const [name, value] of partSettings(item)) control(name, value);
            for (const line of partLines(item).slice(0, PART))
              show(line);
          } else if (item.tag === 'table') {
            const { tones = [] } = item;
            const rows = rowsOf(item);
            const marks = rowMarks(item);
            // The rows a person marked are a setting. All of them are on screen.
            if (item.scrub)
              control(
                item.label,
                marks.map((at) => rows[at][0]).join(', ') || 'none'
              );
            rows.forEach((row, r) => {
              const cells = row.map((text, c) => {
                const tone = tones.find(([tr, tc]) => tr === r && tc === c)?.[2];
                return tone ? `${text} (${toneName(tone)})` : text;
              });
              showRow(cells.join(' · ') + (marks.includes(r) ? ' (marked)' : ''));
            });
          } else if (item.scrub)
            control(item.label, item.labels?.[markOf(item) ?? 0] ?? '');
          else if (item.tag === 'box' && item.pressed !== undefined) {
            let last = at;
            while (node.items[last + 1]?.depth > item.depth) last++;
            const words = node.items.slice(at + 1, last + 1).map((p) => p.text);
            control(
              item.label || words.find((text) => text?.trim()),
              item.pressed
            );
            read = last;
          } else if (item.drag)
            control(item.label, placeNote(item, drawingOf(node.items, at)));
          else if (item.tag === 'metric')
            show(
              `${item.label}: ${item.text}` +
                (item.tone ? ` (${toneName(item.tone)})` : '') +
                (item.detail ? `, ${item.detail}` : '')
            );
          else if (item.tag === 'facts')
            for (const row of item.rows ?? []) show(row.join(': '));
          else if (item.tag === 'note' && item.label)
            show(`${item.label}: ${item.text}`);
          else if (item.tag === 'button') {
            // Only a button that stays pressed holds a setting.
            if (item.pressed !== undefined)
              control(item.text || item.label, item.pressed);
          } else show(item.text);
        }
        break;
      }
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
        for (const [name, value] of node.rows) showRow(`${name}: ${value}`);
        break;
      case 'text':
        show(node.value);
        break;
    }
  }
  if (!privateFrame(frame)) frame.nodes.forEach(read);
  return { controls, shows };
}

/** The names of the controls whose value is not what it was. */
function changed(was: readonly AnswerUiControl[], now: readonly AnswerUiControl[]) {
  return now
    .filter((control, at) => {
      // By name, first in its own place. In that place too when only the name
      // changed. A control that was not there has not moved.
      const same = (old?: AnswerUiControl) => old?.label === control.label;
      const old = same(was[at])
        ? was[at]
        : was.find(same) ?? (was.length === now.length ? was[at] : undefined);
      return old && old.value !== control.value;
    })
    .map((control) => control.label);
}

/** Spoken results omit tables and the controls themselves. */
function changedResult(before: Frame, after: Frame) {
  if (before.nodes === after.nodes) return false;
  if (newResults(before, after)) return true;
  const oldRows: string[] = [];
  const rows: string[] = [];
  const was = describeFrame(before, oldRows);
  const now = describeFrame(after, rows);
  return (
    changed(was.controls, now.controls).length > 0 ||
    oldRows.length !== rows.length ||
    oldRows.some((row, i) => row !== rows[i])
  );
}

/** The first use of a block after a message, and what has changed since. */
interface Uses {
  readonly sent: number;
  readonly from: readonly AnswerUiControl[];
  readonly moved: Set<string>;
}

/**
 * One mounted block's side of `AnswerUiSettings`. A completed frame can
 * report its control kinds. Only a used block shares its settings.
 */
export function createSettingsReporter(
  settings: () => AnswerUiSettings | undefined,
  where: () =>
    | { readonly message: string | undefined; readonly block: number }
    | undefined,
  review = authoredControlsFor
) {
  const automatic = createControlReporter(review);
  let frame: Frame | null = null;
  let ready = false;
  let local = false;
  let owner: AnswerUiSettings | undefined;
  let forget: (() => void) | undefined;
  let uses: Uses[] = [];
  let pending: number | undefined;
  let result: number | undefined;
  let provisional: { previous: number | undefined } | undefined;
  function untrack() {
    forget?.();
    forget = undefined;
  }
  function drop() {
    untrack();
    owner = undefined;
    uses = [];
    pending = result = undefined;
    provisional = undefined;
  }
  const read: Parameters<AnswerUiSettings['track']>[0] = (since) => {
    if (!uses.length) return;
    const at = where();
    if (!frame || at?.message === undefined) return undefined;
    const now = describeFrame(frame);
    // The last use that changed a control is the one that counts.
    const moved = new Map<string, number>();
    if (since)
      for (const use of uses)
        for (const label of [...use.moved, ...changed(use.from, now.controls)])
          moved.set(label, since(use.sent));
    return {
      message: at.message,
      block: at.block,
      controls: now.controls.map((control) => {
        const saidSince = moved.get(control.label);
        return saidSince === undefined ? control : { ...control, saidSince };
      }),
      shows: now.shows,
    };
  };
  const rendered: NonNullable<Parameters<AnswerUiSettings['track']>[1]> = (message, since) => {
    if (!ready || !frame || where()?.message !== message) return;
    const controls = renderedControls(frame);
    if (!controls.length) return;
    const changed = result !== undefined && since(result) === 0;
    return { message, controls, changed };
  };
  return {
    /** The frame on screen, or null when no controls are. */
    frame(
      next: Frame | null,
      complete = true,
      rejection?: InputRejection | null,
      binding?: ControlBinding
    ) {
      // A conditional can hide the local view without ending its block.
      local = next !== null && (local || privateFrame(next));
      // Delivery publishes the frame before its refusal. A renderer can see
      // either a single snapshot or both notifications for the same frame.
      const refused = rejection && rejection.code !== 'clock-stopped';
      automatic.frame(binding, next, complete && !refused);
      if (refused && next === frame && provisional) result = provisional.previous;
      provisional = undefined;
      // Only the response to an edit counts. A later tick may move controls.
      if (
        pending !== undefined && frame && next && !local && complete &&
        !refused && changedResult(frame, next)
      ) {
        provisional = { previous: result };
        result = pending;
      }
      pending = undefined;
      frame = local ? null : next;
      ready = complete;
      const store = frame ? settings() : undefined;
      if (owner !== store) {
        drop();
        owner = store;
        if (store?.rendered) forget = store.track(read, rendered);
      }
    },
    /** Called before a use reaches the answer, so the frame is from before it. */
    used() {
      automatic.used();
      const store = settings();
      if (!frame || !store) return;
      const { controls } = describeFrame(frame);
      const sent = store.sent();
      provisional = undefined;
      if (ready) pending = sent;
      const last = uses.at(-1);
      if (last?.sent === sent)
        for (const label of changed(last.from, controls)) last.moved.add(label);
      else uses.push({ sent, from: controls, moved: new Set() });
      untrack();
      forget = store.track(read, rendered);
    },
    release() {
      automatic.release();
      drop();
      frame = null;
      ready = false;
    },
  };
}
