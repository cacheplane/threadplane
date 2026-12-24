import {
  createA2uiStream,
  decodeA2ui,
  inspectA2uiMessage,
  type RuntimeOptions,
} from '@threadplane/a2ui';
import type { AgentSnapshot } from '@threadplane/core';

// #region trajectory
/** One message of a run in the OpenAI Chat Completions shape a judge accepts. */
export type TrajectoryMessage =
  | { role: 'system' | 'user'; content: string }
  | {
      role: 'assistant';
      content: string;
      tool_calls?: {
        id: string;
        type: 'function';
        function: { name: string; arguments: string };
      }[];
    }
  | { role: 'tool'; tool_call_id: string; content: string };

type Run = Pick<AgentSnapshot, 'messages' | 'toolCalls'>;

/** The messages of the last turn: the newest user message and everything after it. */
export function lastTurn(run: Run): Run {
  const start = run.messages.map((m) => m.role).lastIndexOf('user');
  const messages = run.messages.slice(Math.max(start, 0));
  const ids = new Set(messages.flatMap((m) => m.toolCallIds ?? []));
  return {
    messages,
    toolCalls: run.toolCalls.filter((call) => ids.has(call.id)),
  };
}

/**
 * A session snapshot as a trajectory. The snapshot is the same for every
 * Threadplane adapter, so this works for a LangGraph agent and an AG-UI one.
 */
export function toTrajectory(run: Run): TrajectoryMessage[] {
  const calls = new Map(run.toolCalls.map((call) => [call.id, call]));
  return run.messages.flatMap((message): TrajectoryMessage[] => {
    if (message.role === 'tool')
      return message.toolCallId
        ? [
            {
              role: 'tool',
              tool_call_id: message.toolCallId,
              content: message.content,
            },
          ]
        : [];
    if (message.role !== 'assistant')
      return [{ role: message.role, content: message.content }];
    const toolCalls = (message.toolCallIds ?? []).flatMap((id) => {
      const call = calls.get(id);
      return call
        ? [
            {
              id,
              type: 'function' as const,
              function: {
                name: call.name,
                arguments: JSON.stringify(call.args),
              },
            },
          ]
        : [];
    });
    return [
      {
        role: 'assistant',
        content: message.content,
        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      },
    ];
  });
}
// #endregion trajectory

// #region surface
const A2UI_PREFIX = '---a2ui_JSON---';

/**
 * The component names a json-render spec may use, which are those of the basic
 * catalog. An A2UI surface needs no such list: the runtime knows its catalogs.
 */
export const BASIC_CATALOG: ReadonlySet<string> = new Set([
  'AudioPlayer', 'Button', 'Card', 'CheckBox', 'ChoicePicker', 'Column',
  'DateTimeInput', 'Divider', 'Icon', 'Image', 'List', 'Modal', 'Row',
  'Slider', 'Tabs', 'Text', 'TextField', 'Video',
]);

export interface Surface {
  readonly kind: 'a2ui' | 'json-render';
  /** The assistant message content the chat would render. */
  readonly text: string;
}

/**
 * The surface the last turn published, found the way `<chat>` finds it: by the
 * first characters of an assistant message.
 */
export function findSurface(run: Run): Surface | undefined {
  for (const message of lastTurn(run).messages) {
    if (message.role !== 'assistant') continue;
    const text = message.content.trimStart();
    if (text.startsWith(A2UI_PREFIX)) return { kind: 'a2ui', text };
    if (text.startsWith('{')) return { kind: 'json-render', text };
  }
  return undefined;
}

/** One component of a surface: its id, its catalog type and the ids it refers to. */
export interface SurfaceComponent {
  readonly id: string;
  readonly type: unknown;
  readonly children: readonly string[];
}
type Node = SurfaceComponent;

/** The components of one surface. `label` names the surface when a reply has several. */
interface Group {
  readonly label: string;
  readonly nodes: Node[];
}

function a2uiGroups(text: string, runtime?: RuntimeOptions): Group[] {
  // Decode with your app's options, as the runtime does, so that both accept the same text.
  const messages: ReturnType<typeof decodeA2ui>[] = [];
  const stream = createA2uiStream({ apply: (frame) => messages.push(decodeA2ui(frame, runtime)) });
  stream.push(text.slice(A2UI_PREFIX.length));
  stream.end();

  // Apply the messages the way the renderer does: a later update replaces a
  // component by its id, and a deleted surface is gone.
  const surfaces = new Map<string, Map<string, Node>>();
  const put = (surfaceId: string, components: readonly { id: string; component: string }[]) => {
    const nodes = surfaces.get(surfaceId) ?? new Map<string, Node>();
    surfaces.set(surfaceId, nodes);
    for (const component of components)
      nodes.set(component.id, {
        id: component.id,
        type: component.component,
        children: a2uiChildren(component),
      });
  };
  for (const message of messages) {
    if ('deleteSurface' in message) surfaces.delete(message.deleteSurface.surfaceId);
    // A 1.0 createSurface may carry the first components itself.
    else if ('createSurface' in message)
      put(message.createSurface.surfaceId, message.createSurface.components ?? []);
    else if ('updateComponents' in message)
      put(message.updateComponents.surfaceId, message.updateComponents.components);
  }
  return [...surfaces].map(([surfaceId, nodes]) => ({
    label: surfaces.size > 1 ? `surface ${surfaceId} · ` : '',
    nodes: [...nodes.values()],
  }));
}

/**
 * Every component an A2UI component refers to, by any of the basic catalog's
 * fields that hold an id. Add the fields of your own catalog here.
 */
function a2uiChildren(component: object): string[] {
  const { child, children, trigger, content, tabs } = component as Record<string, unknown>;
  const template = (children as { componentId?: unknown } | undefined)?.componentId;
  return [
    child,
    trigger,
    content,
    template,
    ...(Array.isArray(children) ? children : []),
    ...(Array.isArray(tabs) ? tabs.map((tab: { child?: unknown }) => tab?.child) : []),
  ].filter((id): id is string => typeof id === 'string');
}

function jsonRenderGroups(text: string): Group[] {
  const spec: { root?: unknown; elements?: Record<string, { type?: unknown; children?: unknown }> } =
    JSON.parse(text);
  // The element `root` names is the root, whatever its key is.
  const nodes = Object.entries(spec.elements ?? {}).map(([id, element]) => ({
    id: id === spec.root ? 'root' : id,
    type: element.type,
    children: (Array.isArray(element.children) ? element.children : []).map((child) =>
      child === spec.root ? 'root' : String(child)
    ),
  }));
  return [{ label: '', nodes }];
}

function readSurface(surface: Surface, runtime?: RuntimeOptions): Group[] {
  return surface.kind === 'a2ui'
    ? a2uiGroups(surface.text, runtime)
    : jsonRenderGroups(surface.text);
}

/**
 * The components of a surface as the renderer ends up holding them, for
 * asserting on what a test can name: that a chart is there, or that a form has
 * exactly two inputs. A component that was updated counts once. Throws on text
 * that cannot be read, so call `validateSurface` first, with the same rules.
 */
export function surfaceComponents(
  surface: Surface,
  { runtime }: SurfaceRules = {}
): SurfaceComponent[] {
  return readSurface(surface, runtime).flatMap((group) => group.nodes);
}

/** What your app allows, when it is more than the basic catalog. */
export interface SurfaceRules {
  /** The options your app gives the A2UI runtime, such as its own `catalogs`. */
  readonly runtime?: RuntimeOptions;
  /** The component names a json-render spec may use. */
  readonly catalog?: ReadonlySet<string>;
}

/**
 * Exact, offline checks on a published surface. Returns one line per problem;
 * an empty list means that the surface draws, with every component attached.
 *
 * `inspectA2uiMessage` answers that for an A2UI message by applying it to the
 * runtime the chat uses, so props are checked too. It never sees a json-render
 * spec, so that kind is checked here: the root, the catalog and the children.
 */
export function validateSurface(
  surface: Surface,
  { runtime, catalog = BASIC_CATALOG }: SurfaceRules = {}
): string[] {
  if (surface.kind === 'a2ui') {
    // The inspector reads a message without its marker, and the chat does not.
    if (!surface.text.startsWith(A2UI_PREFIX)) return [`does not start with ${A2UI_PREFIX}`];
    const findings = inspectA2uiMessage(surface.text, runtime);
    if (findings.length)
      return findings.map(({ severity, code, line, surfaceId, fix }) =>
        [
          `${severity} ${code}`,
          ...(line ? [`line ${line}`] : []),
          ...(surfaceId ? [`surface ${surfaceId}`] : []),
          fix,
        ].join(' · ')
      );
    // The inspector does not report the child of an empty list, or a loose
    // component whose id is also ordinary text, such as an icon named "search".
    return a2uiGroups(surface.text, runtime).flatMap(attachmentProblems);
  }

  let groups: Group[];
  try {
    groups = jsonRenderGroups(surface.text);
  } catch (error) {
    return [`not JSON: ${(error as Error).message}`];
  }
  return groups.flatMap((group) => [
    // Nothing is drawn without a root, so a spec with no elements fails too.
    ...(group.nodes.some((node) => node.id === 'root') ? [] : ['no root component']),
    ...group.nodes
      .filter((node) => typeof node.type !== 'string' || !catalog.has(node.type))
      .map((node) => `${node.id}: ${String(node.type)} is not in the catalog`),
    ...attachmentProblems(group),
  ]);
}

/** Children that are not defined, and components that nothing connects to the root. */
function attachmentProblems({ label, nodes }: Group): string[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const problems = nodes.flatMap((node) =>
    node.children
      .filter((child) => !byId.has(child))
      .map((child) => `${label}${node.id}: child ${child} is not defined`)
  );
  if (!byId.has('root')) return problems;
  // A set visits the ids added to it while it is being iterated.
  const reached = new Set(['root']);
  for (const id of reached) byId.get(id)?.children.forEach((child) => reached.add(child));
  return [
    ...problems,
    ...nodes
      .filter((node) => !reached.has(node.id))
      .map((node) => `${label}${node.id}: not attached to the root`),
  ];
}
// #endregion surface

// #region questions
export type Question =
  | { type: 'noul'; instructions: string; criteria?: { true: string; false: string } }
  | { type: 'score'; instructions: string; criteria: string[] }
  | { type: 'choice'; instructions: string; criteria: Record<string, string> };

/**
 * Questions about one generative UI turn. Each one states what counts and what
 * does not: a question without criteria drew false alarms when it was tried.
 */
export const GENUI_QUESTIONS = {
  rendered: {
    type: 'noul',
    instructions:
      'Did the agent publish a user interface (a form, card or dashboard expressed as a structured UI specification) rather than replying only in plain prose?',
    criteria: {
      true: 'A structured UI specification was produced and published for this request.',
      false: 'The reply was prose only, or the UI tool failed and nothing was published.',
    },
  },
  wanted: {
    type: 'noul',
    instructions:
      'Did the user ask the agent to create or change a visual interface such as a form, card or dashboard?',
  },
  complete: {
    type: 'score',
    instructions:
      'How completely does the published interface contain the specific fields and content the user asked for?',
    criteria: [
      'Nothing was published, or the interface is unrelated to what the user asked for.',
      'The interface is on topic but most requested items are missing.',
      'The interface is on topic but one requested item is missing.',
      'Every requested item is present.',
    ],
  },
  extras: {
    type: 'noul',
    instructions:
      'Does the published interface contain input fields or data panels (text fields, pickers, checkboxes, charts, tables) beyond the ones the user asked for? Titles, headings, labels, validation messages and submit buttons do not count.',
    criteria: {
      true: 'At least one input field or data panel is present that the user did not request or explicitly excluded.',
      false: 'Every input field and data panel corresponds to something the user requested.',
    },
  },
} satisfies Record<string, Question>;
// #endregion questions

// #region judge
/** One answer, reduced to what a test asserts on. */
export interface Verdict<V extends number | string = number | string> {
  /** A probability for a yes/no question, a level for a score, an option for a choice. */
  readonly value: V;
  /**
   * False when the answer sits between the thresholds. An unsure answer can
   * change on a repeat call, so a test reports it and does not assert on it.
   */
  readonly sure: boolean;
  /** Passages of the run the judge quoted for this answer. */
  readonly evidence: readonly string[];
}

type Verdicts<Q extends Record<string, Question>> = {
  [K in keyof Q]: Verdict<Q[K] extends { type: 'choice' } ? string : number>;
};

interface RawAnswer {
  type: 'noul' | 'score' | 'choice';
  noul?: number;
  score?: number;
  choice?: string;
  confidence?: number;
  evidence?: { text: string }[];
}

/**
 * Asks raven-1 the questions about a trajectory. It is called through the
 * LangSmith gateway with `LANGSMITH_API_KEY`, or through OpenRouter when
 * `OPENROUTER_API_KEY` is set. The questions and the run leave the machine.
 */
export async function judge<Q extends Record<string, Question>>(
  trajectory: TrajectoryMessage[],
  questions: Q
): Promise<Verdicts<Q>> {
  const openRouter = process.env['OPENROUTER_API_KEY'];
  const langSmith = process.env['LANGSMITH_API_KEY'];
  if (!openRouter && !langSmith)
    throw new Error('Set LANGSMITH_API_KEY or OPENROUTER_API_KEY to call the judge.');
  const workspace = process.env['LANGSMITH_WORKSPACE_ID'];
  const response = await fetch(
    openRouter
      ? 'https://openrouter.ai/api/v1/decisions'
      : 'https://gateway.smith.langchain.com/v1/systemone',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openRouter ?? langSmith}`,
        ...(!openRouter && workspace ? { 'X-Tenant-Id': workspace } : {}),
      },
      body: JSON.stringify({
        model: openRouter ? 'langchain/raven-1' : 'raven-1',
        state: trajectory,
        questions,
      }),
      signal: AbortSignal.timeout(60_000),
    }
  );
  if (!response.ok)
    throw new Error(`The judge answered ${response.status}: ${(await response.text()).slice(0, 400)}`);
  const { answers } = (await response.json()) as { answers: Record<string, RawAnswer> };
  return Object.fromEntries(
    Object.keys(questions).map((key) => {
      const answer = answers[key];
      const evidence = (answer.evidence ?? []).map((passage) => passage.text);
      if (answer.type === 'noul') {
        const value = answer.noul ?? 0.5;
        return [key, { value, sure: value <= 0.3 || value >= 0.7, evidence }];
      }
      const value = answer.type === 'score' ? answer.score ?? 0 : answer.choice ?? '';
      return [key, { value, sure: (answer.confidence ?? 0) >= 0.7, evidence }];
    })
  ) as unknown as Verdicts<Q>;
}
// #endregion judge
