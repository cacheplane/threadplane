import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import type { RunnableConfig } from '@langchain/core/runnables';
import { tool } from '@langchain/core/tools';
import {
  Command,
  END,
  MessagesAnnotation,
  START,
  StateGraph,
} from '@langchain/langgraph';
import {
  answerUiNode,
  createAnswerUi,
} from '@threadplane/middleware/langgraph';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { providerFor } from './provider';

const task = z.strictObject({ task: z.enum(['calculator', 'count']) });
const pack = tool(({ boxes }) => String(boxes * 6), {
  name: 'pack',
  description: 'Count mugs in full boxes.',
  schema: z.object({ boxes: z.int().min(1).max(12) }),
});

async function gather({ messages }: { messages: BaseMessage[] }) {
  const args = providerFor(messages).pack;
  if (!args) return new Command({ goto: 'respond' });
  const call = {
    type: 'tool_call' as const,
    id: randomUUID(),
    name: pack.name,
    args,
  };
  const result = await pack.invoke(call);
  const request = new AIMessage({
    id: randomUUID(),
    content: '',
    tool_calls: [call],
  });
  return new Command({
    update: { messages: [request, result] },
    goto: 'packed',
  });
}

const ui = createAnswerUi({ allowedCapabilities: ['quantities'] });
const planner = ui.extendPlan(task, z);

function respond(packed: boolean) {
  return async (
    { messages }: { messages: BaseMessage[] },
    config: RunnableConfig
  ) => {
    const provider = providerFor(messages);
    const step =
      provider.plan &&
      planner.parse(await provider.plan(planner.providerSchema));
    const write = answerUiNode(provider.writer, {
      ui,
      selection: () => step?.selection,
      system: step && 'Packing task: ' + step.plan.task,
      toolSelections: () => (packed ? [{ capabilities: ['quantities'] }] : []),
      onPrepare: provider.check,
    });
    return write({ messages }, config);
  };
}

export const builder = new StateGraph(MessagesAnnotation)
  .addNode('gather', gather, { ends: ['respond', 'packed'] })
  .addNode('respond', respond(false))
  .addNode('packed', respond(true))
  .addEdge(START, 'gather')
  .addEdge('packed', END)
  .addEdge('respond', END);
