/* eslint @typescript-eslint/no-unused-vars: "off" */
import type { RunnableConfig } from '@langchain/core/runnables';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { choice, defineDecision, score, yesNo } from '@threadplane/core/decisions';
import { decide, type DecideResult } from './decide.js';
import type { Assert, Equal } from './type-assert.type-test.js';
import type { DecisionModel } from './types.js';

declare const model: DecisionModel;

const route = defineDecision({
  name: 'route',
  questions: {
    topic: choice('What is it about?', { billing: 'Money', bug: 'Broken' }),
    urgent: yesNo('Is it urgent?'),
    depth: score('How deep?', ['brief', 'thorough']),
  },
  resolve: ({ topic }) => ({ status: 'acted', selected: [topic.choice] }),
});

const result = decide(route, { input: [], model });
const factoryResult = decide(route, { input: [], model: () => model });

type Answers = NonNullable<Awaited<typeof result>['answers']>;
export type ChoiceIsUnion = Assert<Equal<Answers['topic']['choice'], 'billing' | 'bug'>>;
export type YesNoIsProbability = Assert<Equal<Answers['urgent']['probability'], number>>;
export type ScoreIsNumber = Assert<Equal<Answers['depth']['score'], number>>;
export type AnswersMayBeUndefined = Assert<
  undefined extends Awaited<typeof result>['answers'] ? true : false
>;
export type FactorySame = Assert<Equal<Awaited<typeof factoryResult>, Awaited<typeof result>>>;
export type ErrorIsUnknown = Assert<Equal<Awaited<typeof result>['error'], unknown>>;
export type ErrorIsOptional = Assert<
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  {} extends Pick<Awaited<typeof result>, 'error'> ? true : false
>;
export type ResultShape = Assert<
  Equal<Awaited<typeof result>, DecideResult<typeof route.questions>>
>;

// @ts-expect-error onError takes only 'fallback' or 'throw'
decide(route, { input: [], model, onError: 'ignore' });

// A node passes its own config whole, so the model's run nests under the node.
declare const runnableConfig: RunnableConfig;
declare const graphConfig: LangGraphRunnableConfig;
decide(route, { input: [], model, config: runnableConfig });
decide(route, { input: [], model, config: graphConfig });
export async function node(_state: unknown, config: LangGraphRunnableConfig) {
  const { record } = await decide(route, { input: [], model, config });
  return { decisions: [record] };
}
