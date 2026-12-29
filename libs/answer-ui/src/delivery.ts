import {
  acceptsInput,
  sameControl,
  type Frame,
  type Rejection,
} from './protocol';
import type {
  AnswerUiNode,
  InputRejection,
  InputValue,
  TextEdit,
  ViewItem,
} from './api';
import { keptPlace, nameOf } from './view/match';
import { rowMarks } from './view/part';
import { mergeText, roomIn } from './view/text';
import {
  chartValue,
  isPointerMove,
  viewPosition,
  viewValue,
} from './primitives';
import { handleBase, numberlinePlace, readCode, stepPlace, turnOf } from './view/codes';

/** One edit in the queue: a node and what it takes. */
export type Entry = [index: number, value: InputValue];

/** Host events target the last published frame, even if the worker is ahead. */
export function createFrameDelivery(
  changed: (frame: Frame) => void,
  onInputRejected?: (reason: InputRejection) => void
) {
  let closed = false;
  let published: Frame | undefined;
  /** The last ones published: the page may still show any of them. */
  const recent: Frame[] = [];
  // The frame whose positions the queue uses. It runs ahead of the published
  // one, which waits until the queue is empty.
  let basis: Frame | undefined;
  /** It also waits when the client has yet to draw what a clock did. */
  let held = false;
  const inputs: Entry[] = [];
  const rejected = new Map<number, InputRejection>();
  // One view holds many controls. Remember which one each rejection is about.
  const blamed = new Map<number, number>();
  let sent: Entry | undefined;
  // Its value as the answer got it: a text may have had to give way.
  let given: InputValue | undefined;
  // The last edit of a text the page may draw the answer to. While the queue
  // is empty the frame has answered them all, but the page draws later, and
  // by then the person may have typed more.
  let heard: number | undefined;
  // What a field still shows although the answer refused it.
  let refused: string | undefined;
  // Which control an item is, for text fields and what the person used, with
  // the names it has had. It is passed on from each frame to the next, so
  // many labels later it is still known.
  const ids = new WeakMap<ViewItem, Set<string>>();
  const marked = new WeakMap<AnswerUiNode, { heard: number; node: AnswerUiNode }>();
  const control = ([index, value]: Entry) =>
    published?.nodes[index]?.type === 'view' ? viewPosition(value) : 0;
  const drafts = new Set<number>();
  // At most one shared promise per installed revision, allocated on demand.
  const deliveries = new Map<
    number,
    {
      promise: Promise<void>;
      resolve: () => void;
      reject: (reason: Error) => void;
    }
  >();
  let delivered = 0;
  const isText = (
    value: InputValue | undefined
  ): value is TextEdit & { text: string } =>
    typeof value === 'object' && typeof value?.text === 'string' && !value.enter;
  const isPress = (i: number) =>
    ['button', 'view'].includes(published?.nodes[i]?.type ?? '');
  function coalescible(
    a: Entry | undefined,
    b: Entry | undefined
  ) {
    if (!a || !b || a[0] !== b[0] || viewPosition(a[1]) !== viewPosition(b[1]))
      return false;
    if (typeof a[1] !== 'number' || typeof b[1] !== 'number')
      return isText(a[1]) && isText(b[1]);
    const node = basis?.nodes[a[0]];
    if (node?.type !== 'view') return false;
    if (isPointerMove(a[1]) && isPointerMove(b[1])) return true;
    if (a[1] > 0 || b[1] > 0) return false;
    const item = node.items[viewPosition(a[1])];
    // The same bar of a chart, or the same thing a person slides along a
    // timeline or across a plot: only where it is now matters. So it is with
    // the aircraft of a map or a runway, the needle of a compass, the head of
    // an arrow, and the step a player is at, whoever asked for it.
    if (
      ['chart', 'plot', 'timeline', 'numberline', 'map', 'compass', 'vectors', 'runway', 'player'].includes(
        item?.tag ?? ''
      )
    )
      return chartValue(a[1])[0] === chartValue(b[1])[0];
    return ['range', 'number'].includes(item?.type ?? '');
  }
  /** Where the control at `at` is in a later list. */
  function kept(from: ViewItem[], at: number, to: ViewItem[]) {
    const id = from[at] && ids.get(from[at]);
    const next = id ? to.findIndex((item) => ids.get(item) === id) : -1;
    return next < 0 ? keptPlace(from, at, to) : next;
  }
  /** Pass on which control is which. One of them may have been used just now. */
  function identify(
    before: ViewItem[],
    after: ViewItem[],
    used: number | undefined,
    value: InputValue | undefined
  ) {
    if (before === after) return;
    const fields = [before, after].map((items) =>
      items.flatMap((item, i) => (item.type === 'text' ? [i] : []))
    );
    const pass = (i: number) => {
      const item = before[i];
      if (!item || (i !== used && item.type !== 'text' && !ids.has(item)))
        return;
      const id = ids.get(item) ?? new Set([nameOf(item)]);
      const known = (now: ViewItem) =>
        // Enter may empty a field, which takes its label back to the first.
        id.has(nameOf(now)) ||
        (i === used && value !== undefined && shows(now, value));
      let to = keptPlace(before, i, after, i === used, known);
      // What is typed changes the label of its field, maybe to one that another
      // field has. It neither moves the fields nor puts another in its place.
      if (
        to === undefined &&
        isText(value) &&
        fields[0].length === fields[1].length
      ) {
        const same = fields[1][fields[0].indexOf(i)];
        if (i === used || item.label === after[same]?.label) to = same;
      }
      if (to === undefined || ids.has(after[to])) return;
      // Few: a label with an amount in it could have any number of them.
      if (id.size < 32) id.add(nameOf(after[to]));
      ids.set(item, id);
      ids.set(after[to], id);
    };
    if (used !== undefined) pass(used);
    for (const i of before.keys()) if (i !== used) pass(i);
  }
  /** Whether a control has exactly what an edit gave it. */
  function shows(p: ViewItem, value: InputValue) {
    if (typeof value !== 'number') return !!value.text && p.text === value.text;
    if (value > 0) return false;
    // A row of a table that was pressed is among its marks.
    if (p.tag === 'table') return rowMarks(p).includes(chartValue(value)[1]);
    // The part, the message, the step or the place that the mark went to.
    if (['tokens', 'sequence', 'steps', 'frames'].includes(p.tag) && p.scrub)
      return p.mark === chartValue(value)[1];
    if (p.tag === 'numberline')
      return p.mark === numberlinePlace(p.min ?? 0, p.max ?? 0, p.step ?? 1, chartValue(value)[1]);
    if (p.tag === 'timeline')
      return p.mark === stepPlace(p.min ?? 0, p.max ?? 0, p.step ?? 1, chartValue(value)[1]);
    // The node that was pressed is marked, and the step that was ticked is done.
    if (p.tag === 'graph') return !!p.marked?.includes(chartValue(value)[1]);
    if (p.tag === 'steps') {
      const [at, on] = chartValue(value);
      return !!p.change && p.done?.[at] === !!on;
    }
    // A plot rounds what it is given to the steps of its own axes, and a map
    // has its aircraft where the answer put it.
    if (p.tag === 'plot' || p.tag === 'map') return false;
    // The cell that was pressed is marked, and the player is at the step.
    if (p.tag === 'cells')
      return Array.isArray(p.mark) && p.mark.includes(chartValue(value)[1]);
    if (p.tag === 'player') return p.step === chartValue(value)[1];
    // The needle, the aircraft and the head of the arrow are on the step.
    if (p.tag === 'compass')
      return turnOf(p.step ?? 1, p.needles?.[0]?.[0] ?? 0) === chartValue(value)[1];
    if (p.tag === 'runway') {
      const most = (p.length ?? 0) + (p.stopway ?? 0);
      const origin = p.from ? p.displaced ?? 0 : 0;
      return p.mark === stepPlace(0, most, p.step ?? 1, chartValue(value)[1], origin);
    }
    if (p.tag === 'vectors') {
      const [, bearing = 0, length = 0] = p.arrows?.[0] ?? [];
      const code = chartValue(value)[1];
      return (
        turnOf(p.step ?? 1, bearing) === code % handleBase &&
        Math.round(length / (p.lengthStep ?? 1)) === Math.floor(code / handleBase)
      );
    }
    if (p.tag !== 'chart') return p.value === viewValue(value);
    const [at, amount] = chartValue(value);
    if (p.scrub) return p.mark === amount;
    return p.series?.[0]?.[1][at] === amount;
  }
  /** The edit as it is when it reaches the answer: a text may have to give way. */
  function fitted(node: AnswerUiNode | undefined, value: InputValue) {
    if (!isText(value) || node?.type !== 'view') return value;
    const p = node.items[value.item];
    if (!p) return value;
    const { text: now = '' } = p;
    const { from = now, text } = value;
    // On top of a refused text it is all the person's own.
    const base = from === refused ? now : from;
    return { ...value, text: mergeText(base, text, now, roomIn(p)).text };
  }
  /**
   * Where the field is that the page meant. It may not have drawn the last
   * frames yet, and a key pressed until then must reach the field it was
   * pressed in, or none.
   */
  function locate(
    index: number,
    node: AnswerUiNode | undefined,
    value: InputValue
  ): InputValue {
    if (typeof value !== 'object' || node?.type !== 'view') return value;
    const { item, label } = value ?? {};
    if (label === undefined || node.items[item]?.label === label) return value;
    for (const { nodes } of [...recent].reverse()) {
      const old = nodes[index];
      if (old?.type !== 'view' || old.items[item]?.label !== label) continue;
      return { ...value, item: kept(old.items, item, node.items) ?? -1 };
    }
    return { ...value, item: -1 };
  }
  // Whatever the text is, it is made to fit once it is sent.
  const accepts = (node: AnswerUiNode | undefined, value: InputValue) =>
    acceptsInput(node, isText(value) ? { ...value, text: '' } : value);
  /**
   * Whether the steps of what a person moves are what they were. The aircraft
   * of a map or a runway, a needle and the head of an arrow travel as the
   * number of a step, which the answer reads with the steps it has then. So do
   * marks on timelines and number lines, and marks or handles on plots. These steps go
   * by where the axis begins and ends.
   */
  function sameSteps(a: ViewItem, b: ViewItem, code: number) {
    const steps = (p: ViewItem) => {
      if (p.tag === 'timeline' || p.tag === 'numberline') return [p.min, p.max, p.step ?? 1].join();
      if (p.tag === 'plot')
        return chartValue(code)[0] === 1
          ? [p.logX, p.logY, p.grid].join()
          : [p.logX, p.slide].join();
      return ['map', 'compass', 'vectors', 'runway'].includes(p.tag)
        ? [p.step, p.lengthStep, p.length, p.stopway, p.from && p.displaced].join()
        : '';
    };
    return steps(a) === steps(b);
  }
  /** Tell the fields of a frame how much of what was typed it answers. */
  function mark(node: AnswerUiNode): AnswerUiNode {
    if (
      heard === undefined ||
      node.type !== 'view' ||
      !node.items.some((p) => p.type === 'text')
    )
      return node;
    let entry = marked.get(node);
    if (entry?.heard !== heard) {
      const now = heard;
      const items = node.items.map((p) =>
        p.type === 'text' ? { ...p, heard: now } : p
      );
      entry = { heard: now, node: { type: 'view', items } };
      marked.set(node, entry);
    }
    return entry.node;
  }
  function whenFrame(revision: number, installed: number): Promise<void> {
    if (closed) return Promise.reject(Error('Answer closed'));
    if (!Number.isInteger(revision) || revision < 1 || revision > installed)
      return Promise.reject(Error('Unknown revision'));
    if (delivered >= revision) return Promise.resolve();
    const pending = deliveries.get(revision);
    if (pending) return pending.promise;
    let resolve!: () => void, reject!: (reason: Error) => void;
    const promise = new Promise<void>((done, fail) => {
      resolve = done;
      reject = fail;
    });
    deliveries.set(revision, { promise, resolve, reject });
    return promise;
  }

  /**
   * The same edit in another frame, or nothing when it would mean something
   * else there. A note or another field that appears above a control moves
   * it. What the reader types or drags belongs to the control, not its place.
   */
  function carry(
    before: AnswerUiNode,
    after: AnswerUiNode,
    code: InputValue
  ): InputValue | undefined {
    if (before === after) return code;
    if (before.type === 'select' && after.type === 'select')
      return typeof code === 'number' &&
        acceptsInput(after, code) &&
        before.options[code] === after.options[code]
        ? code
        : undefined;
    if (before.type !== 'view' || after.type !== 'view')
      return acceptsInput(after, code) ? code : undefined;
    const at = viewPosition(code);
    const to = kept(before.items, at, after.items);
    if (to === undefined) return undefined;
    if (typeof code !== 'number') {
      const moved = { ...code, item: to };
      return accepts(after, moved) ? moved : undefined;
    }
    // The position is the low part of either kind of code.
    const moved = code + (code > 0 ? to - at : at - to);
    if (!acceptsInput(after, moved)) return undefined;
    const [from, item] = [before.items[at], after.items[to]];
    // A place that is counted in steps is another place once the steps are others.
    if (code < 0 && !sameSteps(from, item, code)) return undefined;
    if (
      (from.tag === 'select' || from.tag === 'choice') &&
      code < 0 &&
      from.options?.[viewValue(code)] !== item.options?.[viewValue(moved)]
    )
      return undefined;
    return moved;
  }
  function hear(n: number | undefined) {
    if (n !== undefined) heard = Math.max(heard ?? 0, n);
  }
  /** A place in one frame follows its control into the next. */
  function follow(before: Frame, after: Frame) {
    for (const index of rejected.keys()) {
      const [a, b] = [before.nodes[index], after.nodes[index]];
      if (a === b || a?.type !== 'view' || b?.type !== 'view') continue;
      blamed.set(
        index,
        kept(a.items, blamed.get(index) ?? -1, b.items) ?? -1
      );
    }
  }
  /** Text the answer has already taken. The person left the field, or Enter. */
  const old = ([, value]: Entry) =>
    isText(value) && value.from === value.text && value.text !== refused;
  function stale(index: number, value: InputValue, revision: number) {
    // The field shows what is true now.
    if (typeof value === 'object') hear(value.n);
    blamed.set(index, control([index, value]));
    rejected.set(index, { code: 'stale-input', index, revision });
  }

  // The compiler fixes each setter by position, but the same numeric choice
  // can acquire a different meaning. Only forward edits that still apply.
  function reconcile(next: Frame, selective: boolean) {
    // The answer took it. Whatever it made of the text is the text now.
    if (sent && typeof sent[1] === 'object') {
      hear(sent[1].n);
      refused = undefined;
    }
    for (const [index, b] of next.nodes.entries()) {
      const a = basis?.nodes[index];
      if (a === b || a?.type !== 'view' || b.type !== 'view') continue;
      const used = sent?.[0] === index ? sent[1] : undefined;
      const at = used === undefined ? undefined : viewPosition(used);
      identify(a.items, b.items, at, sent && given);
    }
    sent = undefined;
    for (let pos = inputs.length - 1; pos >= 0; pos--) {
      const [index, value] = inputs[pos];
      const before = basis?.nodes[index],
        after = next.nodes[index];
      if (!selective) {
        if (!sameControl(before, after) || !acceptsInput(after, value))
          throw Error('Control changed');
        continue;
      }
      if (!before || before.type !== after?.type)
        throw Error('Control replaced');
      const code = carry(before, after, value);
      if (code === undefined) {
        inputs.splice(pos, 1);
        stale(index, value, next.revision);
      } else inputs[pos] = [index, code];
    }
    if (basis && selective) follow(basis, next);
    basis = next;
    // All that was sent before the first one is answered. Its handler must
    // not run again for a text it had.
    for (; inputs.length && old(inputs[0]); inputs.shift()) {
      const [, value] = inputs[0];
      if (typeof value === 'object') hear(value.n);
    }
    if (inputs.length) return next;
    // Controlled inputs may have a native draft even if the user handler
    // ignored the change. Reapply the accepted value on the next publication.
    for (const index of drafts) {
      if (next.nodes[index] !== published?.nodes[index]) drafts.delete(index);
    }
    if (!drafts.size && !rejected.size) return next;
    const nodes = next.nodes.slice();
    for (const index of rejected.keys()) drafts.add(index);
    for (const index of drafts) nodes[index] = { ...nodes[index] };
    drafts.clear();
    return { ...next, nodes };
  }

  return {
    whenFrame,
    reconcile,
    enqueue(index: number, value: InputValue) {
      const shown = published?.nodes[index];
      value = locate(index, shown, value);
      if (closed || !shown || !accepts(shown, value)) return false;
      const target = basis?.nodes[index];
      if (target && target !== shown) {
        const code = carry(shown, target, value);
        if (code === undefined) {
          stale(index, value, published?.revision ?? 0);
          return false;
        }
        value = code;
      }
      if (blamed.get(index) === control([index, value])) rejected.delete(index);
      // A single view can contain many handlers. Never move a range
      // change past another item whose handler may observe that value.
      if (coalescible(inputs.at(-1), [index, value])) {
        const skipped = inputs.pop()?.[1];
        // One step from where the first of them began.
        if (typeof skipped === 'object' && typeof value === 'object')
          value = { ...value, from: skipped.from };
      }
      // A press observes all preceding changes. Only coalesce drags within
      // the current run of continuous inputs, never across a button press.
      if (!isPress(index)) {
        for (let pos = inputs.length - 1; pos >= 0; pos--) {
          const i = inputs[pos][0];
          if (isPress(i)) break;
          if (i === index) {
            inputs.splice(pos, 1);
            break;
          }
        }
      }
      if (!inputs.length) {
        const node = (basis ?? published)?.nodes[index];
        const type =
          node?.type === 'view' && node.items[viewPosition(value)]?.type;
        // A number says itself again when the person leaves it or presses
        // Enter. On its way to the answer it needs no second time.
        if (sent?.[0] === index && sent[1] === value && type === 'number')
          return false;
        // Unless a frame waits to go out behind it. A held one goes by itself.
        if (!sent && (held || basis === published) && old([index, value])) {
          // The next frame answers this one too.
          if (typeof value === 'object') hear(value.n);
          return false;
        }
      }
      if (inputs.length >= 256) return false;
      inputs.push([index, value]);
      return true;
    },
    take(): Entry | undefined {
      const entry = inputs.shift();
      sent = entry;
      if (!entry) return undefined;
      const [index, value] = entry;
      // The page shows some of them before the answer does. It has to hear of
      // an answer that changed nothing.
      if (
        (!(typeof value === 'number' && value > 0) || readCode(value).point) &&
        published?.nodes[index]?.type === 'view'
      )
        drafts.add(index);
      given = fitted(basis?.nodes[index], value);
      return [index, given];
    },
    retry([index, value]: Entry) {
      // As the person typed it, not as it was sent.
      const entry: Entry =
        typeof value === 'object' && sent ? sent : [index, value];
      sent = undefined;
      if (coalescible(entry, inputs[0])) {
        const newer = inputs[0][1];
        if (typeof newer === 'object' && typeof entry[1] === 'object')
          inputs[0] = [index, { ...newer, from: entry[1].from }];
        return;
      }
      // Mirror enqueue in reverse. A newer drag supersedes an interrupted
      // edit only if no intervening press needs to observe that edit.
      for (const [i] of inputs) {
        if (isPress(i)) break;
        if (i === entry[0]) return;
      }
      inputs.unshift(entry);
    },
    reject({ index, conflictIndex, revision }: Rejection) {
      const at = sent?.[0] === index ? control(sent) : 0;
      const value = sent?.[0] === index ? sent[1] : undefined;
      sent = undefined;
      if (typeof value === 'object' && (value.enter || value.final))
        hear(value.n);
      else if (isText(value)) refused = value.text;
      // Enter is for the text that was there, and that was not taken.
      const [next] = inputs;
      if (
        next?.[0] === index &&
        typeof next[1] === 'object' &&
        next[1].enter &&
        next[1].item === at &&
        !(typeof value === 'object' && value.enter)
      ) {
        inputs.shift();
        hear(next[1].n);
      }
      // A newer edit of the same control answers for this one.
      if (inputs.some((edit) => edit[0] === index && control(edit) === at))
        return;
      blamed.set(index, at);
      rejected.set(index, {
        code: 'constraint',
        index,
        ...(conflictIndex === undefined ? {} : { conflictIndex }),
        revision,
      });
    },
    /** The last frame goes out later, on its own or with the next one. */
    hold() {
      held = true;
    },
    /** Say whether the frame went out. One with edits behind it waits. */
    publish(next: Frame) {
      held = false;
      if (closed || inputs.length) return false;
      published = next;
      basis = next;
      recent.push(next);
      if (recent.length > 8) recent.shift();
      changed(
        next.nodes.some((node) => mark(node) !== node)
          ? { ...next, nodes: next.nodes.map(mark) }
          : next
      );
      while (delivered < next.revision) {
        deliveries.get(++delivered)?.resolve();
        deliveries.delete(delivered);
      }
      for (const reason of rejected.values()) {
        const item = blamed.get(reason.index ?? -1) ?? -1;
        onInputRejected?.(
          reason.code === 'constraint' &&
            item >= 0 &&
            next.nodes[reason.index]?.type === 'view'
            ? { ...reason, item }
            : reason
        );
      }
      rejected.clear();
      return !closed;
    },
    dispose() {
      closed = true;
      published = undefined;
      basis = undefined;
      inputs.length = 0;
      recent.length = 0;
      drafts.clear();
      rejected.clear();
      for (const pending of deliveries.values())
        pending.reject(Error('Answer closed'));
      deliveries.clear();
    },
  };
}
