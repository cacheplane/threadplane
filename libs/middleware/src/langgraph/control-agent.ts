import type { BaseMessage } from '@langchain/core/messages';
import { catalog } from '../answer-ui/catalog.generated.js';
import {
  controlAction,
  controlSchema,
  withFormat,
} from '../answer-ui/control-plan.js';
import type {
  AnswerUi,
  AnswerUiContext,
  AnswerUiPreparation,
  AnswerUiPresentation,
  PreparedAnswerUi,
} from '../answer-ui/index.js';
import {
  activeSnapshot,
  type VerifiedControls,
} from '../answer-ui/receiver/receiver.js';
import { text } from '../answer-ui/receiver/types.js';
import { record } from '../answer-ui/receiver/validation.js';
import { current } from '../answer-ui/selection.js';
import { answerUiMessages, withSystemInstructions } from './answer-ui.js';
import { projectControls, type ControlReplay } from './control-projection.js';

interface AgentOptions<Plan> {
  ui: AnswerUi;
  planner: {
    providerSchema: Record<string, unknown>;
    parse(raw: unknown): { plan: Plan; selection: unknown };
  };
  replay?: ControlReplay;
}

function matchesFollowUp(context: AnswerUiContext, messages: BaseMessage[]) {
  const previous = messages.at(-2);
  const request = messages.at(-1);
  return (
    current(context) &&
    text(context.previousMessage, 256) &&
    previous?.type === 'ai' &&
    previous.id === context.previousMessage &&
    request?.type === 'human' &&
    request.id === context.turnId
  );
}

/** Only the host may bind a plain follow-up suggestion to this planning turn. */
function bindFollowUp(selection: unknown, binding: AnswerUiContext): unknown {
  if (!record(selection) || 'binding' in selection) return selection;
  const intent = Object.getOwnPropertyDescriptor(selection, 'intent');
  if (intent && !Object.hasOwn(intent, 'value')) return false;
  if (!record(intent?.value)) return selection;
  const followUp = Object.getOwnPropertyDescriptor(intent.value, 'followUp');
  if (followUp && !Object.hasOwn(followUp, 'value')) return false;
  if (followUp?.value == null) return selection;
  // Let preparation reject unknown fields without invoking their getters.
  return Object.defineProperties(
    { binding },
    Object.getOwnPropertyDescriptors(selection)
  );
}

function writerDiagnostics(
  prepared: PreparedAnswerUi,
  controlContext: 'verified' | 'absent' | 'fallback',
  suggestedAction: AnswerUiPresentation | null
) {
  return Object.freeze({
    ...prepared.diagnostics,
    presentation: Object.freeze({ suggestedAction, controlContext }),
  });
}

/** Private writer diagnostics describe the suggested action and availability of verified readings. */
export type ControlAgentDiagnostics = ReturnType<typeof writerDiagnostics>;

interface Turn<Plan, Reply> extends Omit<AnswerUiPreparation, 'selection'> {
  messages: BaseMessage[];
  controls?: VerifiedControls;
  plan(
    messages: BaseMessage[],
    schema: Record<string, unknown>
  ): Promise<unknown>;
  write(
    messages: BaseMessage[],
    plan: Plan | undefined,
    diagnostics: ControlAgentDiagnostics
  ): Promise<Reply>;
}

// Provider errors and their causes can contain the entire private request.
async function privateRequest<T>(
  stage: 'planner' | 'writer',
  call: () => Promise<T>
): Promise<T> {
  try {
    return await call();
  } catch (error) {
    const message = `Private ${stage} failed`;
    let aborted = false;
    try {
      aborted = error instanceof Error && error.name === 'AbortError';
    } catch {
      // A throwing error accessor can also expose the request.
    }
    if (aborted) throw new DOMException(message, 'AbortError');
    throw new Error(message);
  }
}

/** Compose the application's existing planner and writer below provider tracing.
 * Do not checkpoint, trace or stream the prepared input. Return only the reply. */
export function createControlAgent<Plan>({
  ui,
  planner,
  replay,
}: AgentOptions<Plan>) {
  const guidance = catalog.controls;
  const ordinary = controlSchema(planner.providerSchema);
  return async function answer<Reply>({
    messages,
    controls,
    context,
    toolSelections,
    plan,
    write,
  }: Turn<Plan, Reply>): Promise<Reply> {
    const snapshot = activeSnapshot(controls);
    const invocation = context?.invocationId;
    const binding =
      context && matchesFollowUp(context, messages)
        ? { ...context }
        : undefined;
    const authorized = () =>
      !context ||
      (context.invocationId === invocation &&
        current(context) &&
        (!snapshot ||
          (context.threadId === snapshot.thread &&
            context.branchId === snapshot.branch &&
            context.turnId === snapshot.turn &&
            (context.previousMessage === undefined ||
              context.previousMessage === messages.at(-2)?.id))));
    const candidate = authorized()
      ? projectControls(messages, snapshot, replay)
      : undefined;
    const valid = authorized();
    const projected = valid && candidate?.current() ? candidate : undefined;
    const planning = projected
      ? withSystemInstructions(
          projected.messages(),
          guidance.planning + guidance.context
        )
      : withSystemInstructions(messages, guidance.standard);
    const schema = structuredClone(
      projected
        ? controlSchema(planner.providerSchema, projected.surface)
        : ordinary
    );
    const raw = projected
      ? await privateRequest('planner', () => plan(planning, schema))
      : await plan(planning, schema);
    // Even the business result may echo a reading. Check before handing it
    // to application validators and again after any custom transforms.
    const expired = () =>
      projected &&
      (!authorized() ||
        snapshot !== activeSnapshot(controls) ||
        !projected.current());
    const fallback = () => {
      const prepared = ui.prepare();
      return write(
        answerUiMessages({ messages, prepared }),
        undefined,
        writerDiagnostics(prepared, 'fallback', null)
      );
    };
    if (expired()) return fallback();
    let benefit: unknown;
    let parsed: ReturnType<typeof planner.parse>;
    let prepared: PreparedAnswerUi;
    try {
      let business = raw;
      if (record(raw)) {
        // Ignore inherited suggestions and never evaluate a benefit accessor.
        const field = Object.getOwnPropertyDescriptor(raw, 'benefit');
        if (field && Object.hasOwn(field, 'value')) benefit = field.value;
        business = Object.fromEntries(
          Object.keys(raw)
            .filter((key) => key !== 'benefit')
            .map((key) => [key, raw[key]])
        );
      }
      if (expired()) return fallback();
      parsed = planner.parse(business);
      if (expired()) return fallback();
      const selection =
        binding && valid && authorized() && matchesFollowUp(binding, messages)
          ? bindFollowUp(parsed.selection, binding)
          : parsed.selection;
      prepared = ui.prepare({ selection, context, toolSelections });
    } catch (error) {
      if (!projected) throw error;
      if (expired()) return fallback();
      throw new Error('Invalid private business plan');
    }
    if (expired()) return fallback();
    const action =
      valid && !prepared.diagnostics.rejections.includes('stale')
        ? controlAction(benefit, projected?.surface) ?? null
        : null;
    const final = action
      ? withFormat(prepared, action, projected?.surface)
      : prepared;
    const input = answerUiMessages({
      messages: projected ? projected.messages() : messages,
      system: projected ? guidance.context : undefined,
      prepared: final,
    });
    const controlContext = projected
      ? 'verified'
      : controls
      ? 'fallback'
      : 'absent';
    const business = parsed.plan;
    const diagnostics = writerDiagnostics(final, controlContext, action);
    if (expired()) return fallback();
    return projected
      ? privateRequest('writer', () => write(input, business, diagnostics))
      : write(input, business, diagnostics);
  };
}
