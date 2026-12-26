'use client';
import {
  Suspense,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { createJson, type Json, type JsonNode } from '@threadplane/content/json';
import type { Message } from '@threadplane/core';
import {
  presentMessage,
  renderableSpec,
  type AnswerUiPart,
  type MessageParts,
  type MessagePresentation,
  type MessageRow,
} from '@threadplane/content/messages';
// A relative import would bypass the package's browser condition and break synchronous SSR or code splitting.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { SpecSurface } from '#chat-renderer';
import type {
  ReactRenderFunctions,
  ReactRenderHandlers,
  ReactRenderRegistry,
  RenderElementData,
  RenderEvent,
  RenderSpecData,
  RenderSpecProps,
  RenderStore,
  RenderViewProps,
} from '../render/index.js';
import { GenerativeUiSkeleton } from './genui-skeleton.js';
import { Rendered, SourceDetails, SurfaceBoundary } from './surface.js';

/** A2UI content carried by one assistant message, handed to `MessageGenerativeUi.renderA2ui`. */
export interface MessageA2uiContent {
  readonly messageId: string;
  /**
   * The message content after its `---a2ui_JSON---` marker: newline-delimited
   * A2UI envelopes. While the message streams it grows, and its last line may
   * be incomplete.
   */
  readonly source: string;
  /** True while the message is still streaming. */
  readonly streaming: boolean;
  /** The transcript's "Building UI…" placeholder, to show until a surface is ready. */
  readonly skeleton: ReactNode;
}

/** Something that happened in one message's spec tree, handed to `MessageGenerativeUi.onRenderEvent`. */
export interface MessageRenderEvent {
  readonly messageId: string;
  /** An action that ran, a state write, or a value a view reported; see `RenderEvent`. */
  readonly event: RenderEvent;
}

/** Text of the source disclosure under a surface; see `MessageGenerativeUi.sourceDetails`. */
export interface MessageSourceLabels {
  /** The disclosure's toggle. Defaults to "Details". */
  readonly summary?: string;
  /** Heading over a spec's source. Defaults to "Layout source". */
  readonly spec?: string;
  /** Heading over A2UI source. Defaults to "Response source". */
  readonly a2ui?: string;
  /** Heading over an Answer UI block's source. Defaults to "Block source". */
  readonly answerUi?: string;
}

/**
 * Text chat shows in place of an Answer UI block, and hands to
 * `MessageAnswerUi.render` for the states the renderer owns.
 *
 * @experimental
 */
export interface AnswerUiPartLabels {
  /**
   * Shown, with `role="status"`, for a block that never finished: its closing
   * fence did not arrive, or it is past a limit.
   */
  readonly incomplete: string;
  /** Shown, with `role="status"`, when rendering a block throws. */
  readonly unavailable: string;
  /** Names the renderer's own Retry control. Chat does not render one. */
  readonly retry: string;
  /**
   * Beside a block that waits for a click, since its message was there before
   * this page saw it. Chat's own text is "This interactive block has not run
   * yet."
   */
  readonly waiting?: string;
  /**
   * The control that runs such a block. Chat's own text is "Run". Its name
   * ends in a number when the message has several blocks.
   */
  readonly run?: string;
}

/**
 * What `MessageAnswerUi.render` receives for one interactive block.
 *
 * @experimental
 */
export interface AnswerUiPartProps {
  /**
   * The block: its untrusted `source`, its `phase`, and the `key`, `index`
   * and `epoch` that identify it within the message. The same object is
   * passed again while none of its fields changed.
   */
  readonly part: AnswerUiPart;
  /** The assistant message that carries the block. */
  readonly message: Message;
  /** Localizable; defaults in English. */
  readonly labels: AnswerUiPartLabels;
}

/**
 * How `answer-ui-v1` blocks inside Markdown answers are run and shown. Every
 * member is optional. See `MessageGenerativeUi.answerUi`.
 *
 * @experimental
 */
export interface MessageAnswerUi {
  /**
   * Replaces chat's own rule for which messages may run blocks. Its answer
   * decides alone: the blocks of an accepted message run at once, and a
   * refused message shows its fences as code. Authorize by trusted
   * provenance, for example an ID the application's own session produced.
   * Never decide from the message text.
   *
   * Leave it out for chat's rule. A block runs by itself when its message is
   * a new reply: this page saw it arrive, or joined the run that is writing
   * it. In any other message, such as one of a reopened conversation, a block
   * shows a Run button, and nothing of it is compiled or run before the
   * person presses it. Both answers last as long as the session object, and a
   * program that ran is not asked about again when the server gives its
   * message another id.
   *
   * `Chat` asks on every projection through its default projector, so an
   * inline function is fine and the answer may change for the same message.
   * `MessageList` alone, and `Chat` with its own `content` projector, do not
   * call it and never ask to run: authorize there with
   * `createMessageContent({ answerUi })`, and an authorized block runs.
   *
   * A projector made that way loads the block tracker on first use, so its
   * first projection of an authorized message has the block's fence withheld
   * and no block. `Chat` renders again when the tracker arrives. Rows that
   * are projected once and passed to `MessageList` are never projected
   * again, and their blocks never appear: for those, either project again
   * when `content.subscribe` calls back, or pass the projector
   * `parts: createMessageParts` from `@threadplane/content/message-parts`,
   * which makes every projection complete.
   */
  readonly accepts?: (message: Message) => boolean;
  /**
   * Makes the block tracker of one message: `createMessageParts` from
   * `@threadplane/content/message-parts`. Leave it out and `Chat` loads the
   * tracker the first time an authorized message names the block language,
   * so a Markdown-only transcript never downloads it; the first render of
   * such a message, on a server and in a browser alike, is then its prose
   * with the fence withheld, and the block appears when the tracker arrives.
   * Set it to have blocks in the first render, including a server render,
   * at the cost of the tracker in the first download. Read once for each
   * session by `Chat`'s default projector; `MessageList` alone, and `Chat`
   * with its own `content` projector, ignore it.
   *
   * @example
   * ```tsx
   * import { createMessageParts } from '@threadplane/content/message-parts';
   *
   * <Chat
   *   session={session}
   *   generativeUi={{
   *     answerUi: { parts: createMessageParts },
   *   }}
   * />
   * ```
   */
  readonly parts?: () => MessageParts;
  /**
   * Renders one block in place of the built-in renderer, which loads with the
   * first block that runs. Called for every block whose phase is `streaming`,
   * `closed` or `complete`, never for an `incomplete` one: chat removes the
   * block and shows the `incomplete` label itself. A finished block stays when
   * its run is stopped or fails. A throw is contained: that block shows the
   * `unavailable` label, the rest of the message stays, and the block is
   * rendered again only when its phase changes or its source is replaced. A
   * render that suspends, such as a `React.lazy` renderer, shows the
   * transcript's placeholder in the block's place until it is ready.
   */
  readonly render?: (props: AnswerUiPartProps) => ReactNode;
  /** Replaces any of the English labels. */
  readonly labels?: Partial<AnswerUiPartLabels>;
}

/**
 * Generated UI inside the transcript. Each part is separate: an assistant
 * message is rendered as a surface only for the kinds configured here, and
 * every other message keeps its Markdown. Answer UI blocks inside that
 * Markdown need no configuration; see `answerUi`.
 */
export interface MessageGenerativeUi {
  /**
   * Views by component name. With it, an assistant message whose content is a
   * json-render spec (`{ "root": …, "elements": … }`) renders as that tree in
   * place of its text. Elements appear as each one finishes streaming (see
   * `progressive`), and a placeholder stands in until the root element has.
   * The tree is read-only unless `handlers`, `store` or `onRenderEvent` is set.
   */
  readonly registry?: ReactRenderRegistry;
  /**
   * Renders a streaming spec as it arrives instead of one finished element at
   * a time. An element appears once its `type` has finished, its string props
   * grow as they stream, and other props, child IDs, `visible` and `repeat`
   * apply once each has finished. Its `on` bindings apply only once the whole
   * element has, so no action runs with half-written params. A spec's own
   * `state` is seeded one top-level path at a time as each value finishes,
   * and a value a view has already written is kept. Views can tell a partial
   * element by `loading`. A finished spec renders the same either way. Off
   * unless set.
   */
  readonly progressive?: boolean;
  /** Computed functions for spec props; see `RenderSpecProps.functions`. */
  readonly functions?: ReactRenderFunctions;
  /** Rendered for a spec component the registry lacks; see `RenderSpecProps.fallback`. */
  readonly fallback?: ComponentType<RenderViewProps>;
  /**
   * Shown in place of a spec element while a bound prop has no value yet; see
   * `RenderSpecProps.pendingFallback`. `null` mounts every element at once.
   */
  readonly pendingFallback?: ComponentType<RenderViewProps> | null;
  /**
   * Actions a spec's `on` bindings may run; see `RenderSpecProps.handlers`. A
   * binding that names an action missing here does nothing. Setting this
   * makes spec trees interactive: views get `emit`, and `set` to write state.
   */
  readonly handlers?: ReactRenderHandlers;
  /**
   * One state owner shared by every spec in the transcript, in place of each
   * spec's own `state`. Without it, an interactive spec keeps state of its
   * own, seeded from its `state` and dropped with its row.
   */
  readonly store?: RenderStore;
  /** Notified when a spec's action runs, its state changes, or a view reports a result. */
  readonly onRenderEvent?: (event: MessageRenderEvent) => void;
  /**
   * Renders an assistant message whose content starts with the
   * `---a2ui_JSON---` marker, in place of its text. The application parses
   * the envelopes, accumulates the surfaces and renders them, for example
   * with `A2uiSurface`; return `content.skeleton` until one is ready.
   */
  readonly renderA2ui?: (content: MessageA2uiContent) => ReactNode;
  /**
   * Answer UI blocks inside Markdown answers, which are on unless this is
   * `false`. An assistant message shows its Markdown and its blocks in order;
   * such a message is still prose, so it keeps its built-in actions and Copy
   * copies the text without the blocks' source. The renderer, the compiler
   * and the runtime load with the first block that runs. With `false`, or
   * for a message that is refused, a block's fence shows as an ordinary code
   * block and nothing is loaded. Pass an object to choose the labels, the
   * renderer or the messages; setting the other options here changes nothing
   * about blocks.
   *
   * @experimental
   */
  readonly answerUi?: false | MessageAnswerUi;
  /**
   * Adds a closed "Details" disclosure under each surface, and under each
   * Answer UI block, that shows the source it was built from. Pass
   * labels to replace its text. Off unless set.
   */
  readonly sourceDetails?: boolean | MessageSourceLabels;
  /** Placeholder text while a surface is being built. Defaults to "Building UI…". */
  readonly skeletonLabel?: string;
}

type SpecState = NonNullable<RenderSpecProps['state']>;
const record = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The same keys, with each value read by `read`. */
const mapValues = <T, R>(
  value: Readonly<Record<string, T>>,
  read: (entry: T) => R
): Record<string, R> =>
  Object.fromEntries(
    Object.entries(value).map(([name, entry]) => [name, read(entry)])
  );

/** A prop the example schemas write as `{ statePath }` is a state binding. */
function props(value: unknown): Record<string, unknown> {
  if (!record(value)) return {};
  return mapValues(value, (prop) =>
    record(prop) &&
    typeof prop['statePath'] === 'string' &&
    Object.keys(prop).length === 1
      ? { $bindState: prop['statePath'] }
      : prop
  );
}

type JsonValue = Extract<JsonNode, { kind: 'object' }>['value'][string];
const finished = (node: JsonNode | undefined): boolean =>
  node?.status === 'complete';

/** Props that are safe to render mid-stream: finished values, and strings as far as they have arrived. */
function partialProps(node: JsonNode | undefined): JsonValue {
  if (node === undefined) return undefined;
  if (node.kind !== 'object') return finished(node) ? node.value : undefined;
  const ready: Record<string, JsonValue> = {};
  for (const [name, prop] of Object.entries(node.children))
    if (finished(prop) || (prop.kind === 'string' && prop.value !== undefined))
      ready[name] = prop.value;
  return ready;
}

function partialChildren(node: JsonNode | undefined): JsonValue {
  return node?.kind === 'array'
    ? node.children.filter(finished).map((child) => child.value)
    : undefined;
}

/**
 * The part of a streaming element that may render now, or null while its type
 * or an open `visible` or `repeat` would change what it is. Its `on` bindings
 * wait for the whole element, so an action never runs with partial params.
 */
function partialElement(
  node: Extract<JsonNode, { kind: 'object' }>
): Readonly<Record<string, JsonValue>> | null {
  if (finished(node)) return node.value;
  const { type, props, children, slots, visible, repeat } = node.children;
  if (type?.kind !== 'string' || !finished(type)) return null;
  if ((visible && !finished(visible)) || (repeat && !finished(repeat)))
    return null;
  return {
    type: type.value,
    props: partialProps(props),
    children: partialChildren(children),
    slots:
      slots?.kind === 'object'
        ? mapValues(slots.children, partialChildren)
        : undefined,
    ...(visible ? { visible: visible.value } : {}),
    ...(repeat ? { repeat: repeat.value } : {}),
  };
}

function childIds(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((child) => typeof child === 'string'))]
    : [];
}

/** The top-level `state` entries whose values have finished, in arrival order. */
function partialState(node: JsonNode | undefined): SpecState | undefined {
  if (node?.kind !== 'object') return undefined;
  if (finished(node)) return node.value as SpecState;
  return Object.fromEntries(
    Object.entries(node.children)
      .filter(([, value]) => finished(value))
      .map(([key, value]) => [key, value.value])
  ) as SpecState;
}

/**
 * The renderable part of a spec that may still be streaming: the elements
 * whose JSON is finished (or, when `progressive`, each element as far as it
 * may render), once the root key and the root element are. A child that has
 * not arrived yet is simply absent, and renders nothing.
 */
function renderable(
  root: JsonNode | null,
  progressive: boolean
): { readonly spec: RenderSpecData; readonly state?: SpecState } | null {
  if (root?.kind !== 'object') return null;
  const key = root.children['root'];
  const nodes = root.children['elements'];
  if (
    key?.kind !== 'string' ||
    key.status !== 'complete' ||
    key.value === undefined ||
    nodes?.kind !== 'object'
  )
    return null;
  const elements: Record<string, RenderElementData> = Object.create(null);
  for (const [id, node] of Object.entries(nodes.children)) {
    if (node.kind !== 'object') continue;
    const value = progressive
      ? partialElement(node)
      : finished(node)
      ? node.value
      : null;
    if (value === null) continue;
    const { type, children, slots, visible, repeat, on } = value;
    if (typeof type !== 'string') continue;
    const path = record(repeat) ? repeat['statePath'] : undefined;
    elements[id] = {
      type,
      props: props(value['props']),
      children: childIds(children),
      slots: record(slots) ? mapValues(slots, childIds) : undefined,
      ...(visible === undefined ? {} : { visible }),
      ...(typeof path === 'string' ||
      (record(path) && typeof path['$item'] === 'string')
        ? { repeat }
        : {}),
      ...(record(on) ? { on } : {}),
    } as RenderElementData;
  }
  if (!Object.hasOwn(elements, key.value)) return null;
  const state = progressive
    ? partialState(root.children['state'])
    : finished(root.children['state']) && root.children['state'].kind === 'object'
    ? (root.children['state'].value as SpecState)
    : undefined;
  return {
    spec: { root: key.value, elements },
    ...(state === undefined ? {} : { state }),
  };
}

/** @internal */
export type SpecTree = NonNullable<ReturnType<typeof renderable>>;

/** @internal What one row's body is, decided once for its content, fallback and actions. */
export type GenerativeUiView =
  | { readonly kind: 'text' }
  /** Half an A2UI marker while streaming: nothing to show yet. */
  | { readonly kind: 'pending' }
  /** A spec; `tree` is null while nothing of it can render yet. */
  | { readonly kind: 'spec'; readonly tree: SpecTree | null }
  | { readonly kind: 'a2ui'; readonly source: string };

const TEXT: GenerativeUiView = { kind: 'text' };
const PENDING: GenerativeUiView = { kind: 'pending' };

/** @internal */
export interface RowPresentation {
  readonly presentation: MessagePresentation;
  readonly view: GenerativeUiView;
  /** A surface stands in for the text, so the row has no text of its own to act on. */
  readonly surface: boolean;
  /**
   * The row's text is its ordered parts, Markdown slices and interactive
   * blocks, from the first token: a row that switched to them when its first
   * block arrived would remount the prose before it.
   */
  readonly inline: boolean;
  /** What Copy copies: what the reader sees as text. */
  readonly copyText: string;
  /** Reports a surface that threw, so the row falls back to its text. */
  readonly onSurfaceError: (source: string) => void;
}

/**
 * @internal True when this row shows A2UI surfaces, the only content that is
 * locked while a run is active or input is blocked. Reads the row's shared
 * presentation, so it agrees with what the row renders.
 */
export function carriesA2ui(
  row: MessageRow,
  options: MessageGenerativeUi | undefined
): boolean {
  if (options?.renderA2ui === undefined || row.role !== 'assistant')
    return false;
  // A row built by hand may predate `presentation`.
  const { presentation } = row as {
    readonly presentation?: MessagePresentation;
  };
  return (
    (presentation ?? presentMessage(row.message, row.markdown)).format ===
    'a2ui'
  );
}

/**
 * @internal The one decision for a row. A format is a surface only when its
 * renderer is configured and the row's presentation names it. A finished
 * spec candidate that is not settled (text that does not parse as JSON) is a
 * surface only when the tree the partial parser materialized can render.
 */
export function useRowPresentation(
  row: MessageRow,
  options: MessageGenerativeUi | undefined
): RowPresentation {
  // A row built by hand may predate `presentation`.
  const presentation = useMemo(
    () =>
      (row as { readonly presentation?: MessagePresentation }).presentation ??
      presentMessage(row.message, row.markdown),
    [row]
  );
  const { content, delivery } = row.message;
  const { generation, phase } = delivery;
  const streaming = phase === 'streaming';
  const assistant = row.role === 'assistant';
  const part = assistant ? presentation.parts[0] : undefined;
  const candidate =
    options?.registry !== undefined && part?.type === 'json-render'
      ? part
      : undefined;
  const wanted = candidate !== undefined;
  const settled = candidate?.settled === true;
  const progressive = options?.progressive === true;
  // One document per row while it streams, so an update parses only what it
  // added. What it holds follows from the content alone, so a render that React
  // repeats or drops leaves nothing a later one cannot replace.
  const parsed = useRef<Json>(undefined);
  const tree = useMemo(() => {
    const kept = parsed.current;
    parsed.current = undefined;
    if (!wanted) return null;
    // This runs outside the surface's boundary, and content from the agent
    // must not take the transcript down: whatever throws here is a placeholder
    // while streaming and text when finished.
    try {
      const next = { generation, phase, content };
      const json = kept ?? createJson(next, { violationPolicy: 'rebuild' });
      json.update(next);
      const { root } = json.getSnapshot();
      if (streaming) parsed.current = json;
      else json.dispose();
      if (!streaming && !settled && !renderableSpec(root?.value)) return null;
      return renderable(root, progressive);
    } catch {
      return null;
    }
  }, [
    wanted,
    settled,
    streaming,
    content,
    generation,
    phase,
    progressive,
  ]);
  const [failed, setFailed] = useState<string>();
  let view = TEXT;
  // A finished surface that threw is text. While streaming, its boundary
  // shows the placeholder and more content gets a new attempt.
  if (!assistant || (failed === content && !streaming)) view = TEXT;
  // Finished content that cannot render as a spec is ordinary text.
  else if (candidate) view = streaming || tree ? { kind: 'spec', tree } : TEXT;
  else if (options?.renderA2ui !== undefined) {
    if (part?.type === 'a2ui') view = { kind: 'a2ui', source: part.source };
    else if (presentation.format === 'pending' && content.trim() !== '')
      view = PENDING;
  }
  const answerUi = presentation.parts.some(
    (each) => each.type === 'answer-ui'
  );
  const inline =
    assistant &&
    options?.answerUi !== false &&
    presentation.format === 'markdown';
  return {
    presentation,
    view,
    surface: view.kind === 'spec' || view.kind === 'a2ui',
    inline,
    // A block that is shown as code is copied as code.
    copyText: answerUi && !inline ? content : presentation.copyText,
    onSurfaceError: setFailed,
  };
}

/**
 * @internal The body of one assistant row: its generated UI when `view` says
 * a configured renderer owns the content, otherwise `text`.
 */
export function GenerativeUiContent({
  row,
  options,
  view,
  onSurfaceError,
  text,
  locked,
}: {
  readonly locked?: boolean;
  readonly row: MessageRow;
  readonly options: MessageGenerativeUi;
  readonly view: GenerativeUiView;
  readonly onSurfaceError: (source: string) => void;
  readonly text: ReactNode;
}) {
  const { content, delivery } = row.message;
  const streaming = delivery.phase === 'streaming';
  const skeleton = (
    <div className="tp-chat-generative-ui" data-kind="skeleton">
      <GenerativeUiSkeleton label={options.skeletonLabel} />
    </div>
  );
  // A surface that failed while streaming may still recover with more content.
  const fallback = streaming ? skeleton : text;
  if (view.kind === 'spec' && options.registry !== undefined)
    return (
      <SurfaceBoundary
        source={content}
        fallback={fallback}
        onError={onSurfaceError}
      >
        {/* A renderer that loads on its first spec must not suspend the transcript. */}
        <Suspense fallback={skeleton}>
          <SpecSurface
            row={row}
            options={{ ...options, registry: options.registry }}
            skeleton={skeleton}
            tree={view.tree}
          />
        </Suspense>
      </SurfaceBoundary>
    );
  // Half a marker is not text to show; it settles within a few characters.
  if (view.kind === 'pending') return null;
  if (view.kind !== 'a2ui' || options.renderA2ui === undefined) return text;
  return (
    <SurfaceBoundary
      source={content}
      fallback={fallback}
      onError={onSurfaceError}
    >
      <div
        className="tp-chat-generative-ui"
        data-kind="a2ui"
        inert={locked || undefined}
        aria-busy={locked || undefined}
        onClickCapture={
          locked
            ? (event) => {
                event.preventDefault();
                event.stopPropagation();
              }
            : undefined
        }
        data-streaming={String(streaming)}
      >
        <Rendered
          render={options.renderA2ui}
          value={{
            messageId: row.message.id,
            source: view.source,
            streaming,
            skeleton: <GenerativeUiSkeleton label={options.skeletonLabel} />,
          }}
        />
      </div>
      <SourceDetails kind="a2ui" content={content} options={options} />
    </SurfaceBoundary>
  );
}
