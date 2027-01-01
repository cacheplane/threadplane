import type { BaseMessage } from '@langchain/core/messages';
import { catalog } from '../answer-ui/catalog.generated.js';
import {
  controlAction,
  controlSchema,
  withFormat,
} from '../answer-ui/control-plan.js';
import type {
  AnswerUi,
  AnswerUiPreparation,
  PreparedAnswerUi,
} from '../answer-ui/index.js';
import {
  activeSnapshot,
  type VerifiedControls,
} from '../answer-ui/receiver/receiver.js';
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
    diagnostics: PreparedAnswerUi['diagnostics']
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
        prepared.diagnostics
      );
    };
    if (expired()) return fallback();
    const { benefit, ...rest } = record(raw) ? raw : {};
    let parsed: ReturnType<typeof planner.parse>;
    try {
      parsed = planner.parse(record(raw) ? rest : raw);
    } catch (error) {
      if (!projected) throw error;
      if (expired()) return fallback();
      throw new Error('Invalid private business plan');
    }
    if (expired()) return fallback();
    const prepared = ui.prepare({
      selection: parsed.selection,
      context,
      toolSelections,
    });
    const action =
      valid &&
      !prepared.diagnostics.rejections.includes('stale') &&
      controlAction(benefit, projected?.surface);
    const final = action
      ? withFormat(prepared, action, projected?.surface)
      : prepared;
    const input = answerUiMessages({
      messages: projected ? projected.messages() : messages,
      system: projected ? guidance.context : undefined,
      prepared: final,
    });
    return write(input, parsed.plan, final.diagnostics);
  };
}
