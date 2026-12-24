import { createA2uiMessageParser } from '@threadplane/a2ui';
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

/** The basic catalog both of this example's generative UI modes draw from. */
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

function a2uiGroups(text: string, problems: string[]): Group[] {
  const lines = text.slice(A2UI_PREFIX.length).split('\n').filter((line) => line.trim());
  // The reader accepts A2UI 1.0 and stops at the first line it cannot read. A
  // finished surface should have no such line, so a stop here is a defect.
  const parser = createA2uiMessageParser();
  const messages: ReturnType<typeof parser.push> = [];
  try {
    for (const line of lines) messages.push(...parser.push(`${line}\n`));
  } catch (error) {
    problems.push(
      `line ${messages.length + 1} of ${lines.length} is not an A2UI 1.0 message: ${(error as Error).message}`
    );
  }

  // Apply the messages the way the renderer does: a later update replaces a
  // component by its id, and a deleted surface is gone.
  const surfaces = new Map<string, { created: boolean; components: Map<string, Node> }>();
  const at = (surfaceId: string) => {
    let surface = surfaces.get(surfaceId);
    if (!surface) surfaces.set(surfaceId, (surface = { created: false, components: new Map() }));
    return surface;
  };
  const put = (surfaceId: string, components: readonly { id: string; component: string }[]) => {
    for (const component of components)
      at(surfaceId).components.set(component.id, {
        id: component.id,
        type: component.component,
        children: a2uiChildren(component),
      });
  };
  for (const message of messages) {
    if ('deleteSurface' in message) surfaces.delete(message.deleteSurface.surfaceId);
    else if ('createSurface' in message) {
      // A 1.0 createSurface may carry the first components itself.
      at(message.createSurface.surfaceId).created = true;
      put(message.createSurface.surfaceId, message.createSurface.components ?? []);
    } else if ('updateComponents' in message)
      put(message.updateComponents.surfaceId, message.updateComponents.components);
  }
  if (!surfaces.size) problems.push('no surface is left to render');
  return [...surfaces].map(([surfaceId, surface]) => {
    const label = surfaces.size > 1 ? `surface ${surfaceId} · ` : '';
    if (!surface.created) problems.push(`${label}no createSurface message`);
    return { label, nodes: [...surface.components.values()] };
  });
}

/** Every component an A2UI component refers to, by any of the fields that hold an id. */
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

function jsonRenderGroups(text: string, problems: string[]): Group[] {
  let spec: { root?: unknown; elements?: Record<string, { type?: unknown; children?: unknown }> };
  try {
    spec = JSON.parse(text);
  } catch (error) {
    problems.push(`not JSON: ${(error as Error).message}`);
    return [];
  }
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

function readSurface(surface: Surface, problems: string[]): Group[] {
  return surface.kind === 'a2ui'
    ? a2uiGroups(surface.text, problems)
    : jsonRenderGroups(surface.text, problems);
}

/**
 * The components of a surface as the renderer ends up holding them, for
 * asserting on what a test can name: that a chart is there, or that a form has
 * exactly two inputs. A component that was updated counts once.
 */
export function surfaceComponents(surface: Surface): SurfaceComponent[] {
  return readSurface(surface, []).flatMap((group) => group.nodes);
}

/**
 * Exact, offline checks on a published surface. Returns one line per problem;
 * an empty list means every line parsed, every surface was created and has a
 * root, every component is in the catalog and every component is attached to
 * the root. Pass the catalog your agent draws
 * from; the default is the basic one. Props and data bindings are not checked.
 */
export function validateSurface(
  surface: Surface,
  catalog: ReadonlySet<string> = BASIC_CATALOG
): string[] {
  const problems: string[] = [];
  for (const { label, nodes } of readSurface(surface, problems)) {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    // Nothing is drawn without a root, so a surface with no components fails too.
    if (!byId.has('root')) problems.push(`${label}no root component`);
    for (const node of nodes) {
      if (typeof node.type !== 'string' || !catalog.has(node.type))
        problems.push(`${label}${node.id}: ${String(node.type)} is not in the catalog`);
      for (const child of node.children)
        if (!byId.has(child)) problems.push(`${label}${node.id}: child ${child} is not defined`);
    }
    // A component nothing refers to is never drawn.
    const reached = new Set<string>();
    const visit = (id: string): void => {
      if (reached.has(id)) return;
      reached.add(id);
      byId.get(id)?.children.forEach(visit);
    };
    if (byId.has('root')) {
      visit('root');
      for (const node of nodes)
        if (!reached.has(node.id)) problems.push(`${label}${node.id}: not attached to the root`);
    }
  }
  return problems;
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
