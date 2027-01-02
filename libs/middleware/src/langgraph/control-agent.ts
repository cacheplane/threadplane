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
    const raw = await plan(
      projected
        ? withSystemInstructions(
            projected.messages(),
            guidance.planning + guidance.context
          )
        : withSystemInstructions(messages, guidance.standard),
      structuredClone(
        projected
          ? controlSchema(planner.providerSchema, projected.surface)
          : ordinary
      )
    );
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
    } catch (error) {
      if (!projected) throw error;
      if (expired()) return fallback();
      throw new Error('Invalid private business plan');
    }
    if (expired()) return fallback();
    // Only the host can bind a parsed selection to this planning turn.
    let { selection } = parsed;
    if (
      binding &&
      valid &&
      authorized() &&
      matchesFollowUp(binding, messages) &&
      record(selection) &&
      !('binding' in selection) &&
      record(selection.intent) &&
      selection.intent.followUp != null
    ) {
      // Preserve malformed fields for validation without reading their values.
      selection = Object.defineProperties(
        { binding },
        Object.getOwnPropertyDescriptors(selection)
      );
    }
    const prepared = ui.prepare({
      selection,
      context,
      toolSelections,
    });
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
    return write(input, business, diagnostics);
  };
}
