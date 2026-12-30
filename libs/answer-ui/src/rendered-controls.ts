import type { Frame } from './api.js';
import type {
  AnswerUiBlockSettings,
  AnswerUiControl,
  AnswerUiControlKind,
  ControlBinding,
  ControlSource,
  ControlTurn,
  SyncControls,
} from './settings.js';

/** @internal A literal label and, for a choice, all its literal options. */
export type AuthoredControls = Map<string, {
  kind: 'number' | 'toggle' | 'choice';
  options?: readonly string[];
}>;

// A local investigation or host attachment keeps the entire block private.
export const privateFrame = (frame: Frame) =>
  frame.nodes.some(
    (node) =>
      node.type === 'view' &&
      node.items.some((item) =>
        ['lineage', 'traces', 'edits', 'regions', 'equation', 'unicode'].includes(item.tag)
      )
  );

// Never flatten a frame for automatic sync. A guest may put typed text into
// an unrelated control or label, including after removing the text field.
function safeControls(frame: Frame, authored: AuthoredControls) {
  const controls = new Map<string, AnswerUiControl['value']>();
  function add(
    label: string | undefined,
    value: number | boolean | undefined,
    options?: readonly string[]
  ) {
    if (!label || controls.has(label)) return false;
    const spec = authored.get(label);
    if (!spec) return false;
    switch (spec.kind) {
      case 'choice':
        if (!options || !spec.options || spec.options.length !== options.length ||
            !spec.options.every((option, i) => option === options[i]) ||
            typeof value !== 'number' || !Number.isSafeInteger(value) || !spec.options[value]) return false;
        controls.set(label, spec.options[value]);
        break;
      case 'number':
        if (options || typeof value !== 'number' || !Number.isFinite(value)) return false;
        controls.set(label, value);
        break;
      case 'toggle':
        if (options || typeof value !== 'boolean') return false;
        controls.set(label, value);
        break;
    }
    return true;
  }
  for (const node of frame.nodes) {
    if (node.type === 'slider' && !add(node.label, node.value)) return;
    if (node.type === 'toggle' && !add(node.label, node.value === 1)) return;
    if (node.type === 'select' && !add(node.label, node.value, node.options)) return;
    if (node.type !== 'view') continue;
    for (const item of node.items) {
      if (item.disabled || !item.change) continue;
      if (item.tag === 'input') {
        if (item.type === 'checkbox') {
          if (!add(item.label, item.checked)) return;
        } else if ((item.type !== 'number' && item.type !== 'range') ||
                   !add(item.label, item.value)) return;
      } else if ((item.tag === 'select' || item.tag === 'choice') &&
                 !add(item.label, item.value, item.options)) return;
    }
  }
  return controls;
}

interface MountedBlock {
  readonly binding: ControlBinding;
  readonly authored?: AuthoredControls;
  readonly moved: Map<string, number>;
  frame?: Frame;
  used?: boolean;
}

function sessionStore(hook: ControlBinding['hook']) {
  const blocks = new Set<MountedBlock>();
  const admitted = new Map<string, number>();
  const decisions = new WeakMap<ControlTurn, {
    policy: SyncControls;
    enabled: boolean;
    captured?: MountedBlock[];
  }>();
  let sends = 0;
  let release: (() => void) | undefined;
  const source: ControlSource = {
    enabled(turn) {
      const { mode } = turn;
      if (mode !== 'answer-ui') return false;
      const policies = new Set<SyncControls>();
      for (const block of blocks) policies.add(block.binding.policy);
      const [policy] = policies;
      if (policies.size !== 1 || !policy) return false;
      const prior = decisions.get(turn);
      if (prior) return prior.policy === policy && prior.enabled &&
        !prior.captured?.some(block => !blocks.has(block) || !block.frame);
      const enabled = policy === true || (typeof policy === 'function' && policy({ mode }) === true);
      decisions.set(turn, { policy, enabled });
      return enabled;
    },
    advance({ turnId }) {
      // No labels or values. Only sends in the admitted prefix count, even
      // if the user switches between two branches of the same length.
      admitted.set(turnId, ++sends);
    },
    capture(turn) {
      if (!source.enabled(turn)) return;
      const { messages } = turn;
      const prefix = new Map(messages.map(m => [m.id, m]));
      if (prefix.size !== messages.length) return;
      const users = messages.filter(m => m.role === 'user').map(m => admitted.get(m.id) ?? 0);
      const kinds = new Set<AnswerUiControlKind>();
      const latest = messages.at(-1)?.id;
      const captured: MountedBlock[] = [];
      let changed = false;
      const used = new Map<string, Omit<AnswerUiBlockSettings, 'shows'>>();
      for (const block of blocks) {
        const { binding, frame, authored, moved, used: touched } = block;
        if (!frame || !authored || !binding.policy) continue;
        const { message, generation, content, part } = binding;
        const original = prefix.get(message);
        if (original?.role !== 'assistant' || original.content !== content ||
            original.delivery?.phase !== 'complete' || original.delivery.outcome !== 'success' ||
            original.delivery.generation !== generation) continue;
        const values = safeControls(frame, authored);
        if (!values?.size) continue;
        if (touched || message === latest) captured.push(block);
        const controls: AnswerUiControl[] = [];
        for (const [label, value] of values) {
          const sent = moved.get(label);
          const saidSince = sent === undefined ? undefined : users.filter(n => n > sent).length;
          if (message === latest) {
            const spec = authored.get(label);
            if (!spec) return;
            kinds.add(spec.kind);
            changed ||= saidSince === 0;
          }
          if (touched) controls.push(saidSince === undefined ? { label, value } : { label, value, saidSince });
        }
        if (!controls.length) continue;
        const key = JSON.stringify([message, part.index]);
        used.delete(key);
        used.set(key, { message, block: part.index, controls });
      }
      const rendered = latest && kinds.size
        ? { message: latest, controls: [...kinds], changed } : undefined;
      if (rendered || used.size) {
        const decision = decisions.get(turn);
        if (!decision) return;
        decision.captured = captured;
        return { ...(rendered && { rendered }), settings: [...used.values()].slice(-8) };
      }
      return undefined;
    },
  };
  return {
    mount(block: MountedBlock) {
      blocks.add(block);
      if (!release) {
        try {
          release = hook.register(source);
        } catch {
          // A stale or incompatible host must not take down the renderer.
          blocks.delete(block);
          sessions.delete(hook);
          return;
        }
      }
      return () => {
        if (blocks.delete(block) && !blocks.size) {
          release?.();
          release = undefined;
          sessions.delete(hook);
        }
      };
    },
    touch(block: MountedBlock) {
      blocks.delete(block);
      blocks.add(block);
      return sends;
    },
  };
}

const sessions = new WeakMap<ControlBinding['hook'], ReturnType<typeof sessionStore>>();

/** @internal Separate lifetime and privacy rules from the app-owned settings reader. */
export function createControlReporter(review: (source: string, binding: ControlBinding) => AuthoredControls | undefined) {
  let block: MountedBlock | undefined;
  let forget: (() => void) | undefined;
  let pending: number | undefined;
  let local = false;
  function release() {
    forget?.();
    forget = block = pending = undefined;
    local = false;
  }
  return {
    frame(binding: ControlBinding | undefined, next: Frame | null, ready: boolean) {
      const before = block?.binding;
      if (before && (!binding || before.hook !== binding.hook ||
          before.message !== binding.message || before.generation !== binding.generation ||
          before.content !== binding.content || before.policy !== binding.policy ||
          before.part.key !== binding.part.key || before.part.source !== binding.part.source)) release();
      if (next && (privateFrame(next) || next.nodes.some(node =>
        node.type === 'view' && node.items.some(item => item.type === 'text')))) local = true;
      if (!binding) return;
      if (!block) {
        const { hook, policy, part } = binding;
        if (policy && (!ready || !next)) return;
        block = { binding, moved: new Map(), authored: policy && !local ? review(part.source, binding) : undefined };
        if (policy && !block.authored) return;
        let store = sessions.get(hook);
        if (!store) sessions.set(hook, store = sessionStore(hook));
        forget = store.mount(block);
        if (!forget) {
          block = undefined;
          return;
        }
      }
      const frame = !local && ready && block.authored && next ? next : undefined;
      if (frame && frame === block.frame) return;
      if (pending !== undefined && frame && block.frame && block.authored) {
        const was = safeControls(block.frame, block.authored);
        const now = safeControls(frame, block.authored);
        if (was && now) {
          block.used = true;
          for (const [label, value] of now)
            if (was.has(label) && was.get(label) !== value) block.moved.set(label, pending);
        }
      }
      block.frame = frame;
      pending = undefined;
    },
    used() {
      if (block?.frame) pending = sessions.get(block.binding.hook)?.touch(block);
    },
    release,
  };
}

/** Inspect a frame without copying any label, value or other display text. */
export function renderedControls(frame: Frame): AnswerUiControlKind[] {
  if (privateFrame(frame)) return [];
  const controls = new Set<AnswerUiControlKind>();
  for (const node of frame.nodes) {
    if (node.type === 'slider') controls.add('number');
    if (node.type === 'toggle') controls.add('toggle');
    if (node.type === 'select') controls.add('choice');
    if (node.type === 'button' && !node.disabled) controls.add('action');
    if (node.type !== 'view') continue;
    for (const item of node.items) {
      if (item.disabled) continue;
      // These controls belong to the renderer. Report the kinds supplied
      // by the initial view without reading local drafts or inferring edits.
      if (item.tag === 'motion') controls.add('scrub');
      if (item.tag === 'balance') {
        controls.add('number');
        if (item.solveFor === undefined) controls.add('choice');
      } else if (item.tag === 'solid') {
        controls.add('drag');
        controls.add('action');
      } else if (item.tag === 'slice') {
        controls.add('number');
        controls.add('drag');
        controls.add('action');
        controls.add('choice');
      } else if (item.tag === 'counterexample') {
        controls.add('choice');
        if (item.sample === undefined ? item.length !== 0 : item.sample.length > 0)
          controls.add('toggle');
      }
      if (item.drag || item.pointer) controls.add('drag');
      if (item.scrub) controls.add('scrub');
      if (item.press || item.keyboard)
        controls.add(item.pressed === undefined ? 'action' : 'toggle');
      if (!item.change) continue;
      if (item.tag === 'select' || item.tag === 'choice') controls.add('choice');
      else if (item.tag === 'steps' || item.type === 'checkbox') controls.add('toggle');
      else if (item.type === 'text') controls.add('text');
      else if (item.tag === 'input') controls.add('number');
      else if (item.tag === 'player') controls.add('scrub');
      else controls.add('drag');
    }
  }
  return [...controls];
}
