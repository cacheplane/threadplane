// Compiled by this consumer's own TypeScript against the packed middleware and
// the real `@langchain/core` and `@langchain/typesafe`. It fails to compile when
// the middleware's structural decision types stop agreeing with the real ones.
import { Annotation, MessagesAnnotation } from '@langchain/langgraph';
import { TypeSafeClassifier } from '@langchain/typesafe';
import {
  decide,
  decisionsChannel,
  type DecisionRecord,
} from '@threadplane/middleware/langgraph';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Assert<T extends true> = T;

const route = {
  name: 'route',
  questions: {
    topic: {
      type: 'choice',
      ask: 'What is the user asking about?',
      options: { billing: 'Charges and refunds', bug: 'Something is broken' },
    },
    urgent: { type: 'yesNo', ask: 'Is it urgent?' },
  },
} as const;

// A classifier instance and a factory returning one are both decision models.
export const fromInstance = decide(route, {
  input: [{ role: 'user', content: 'I was charged twice.' }],
  model: new TypeSafeClassifier({ model: 'jev-1.16.0' }),
});
export const fromFactory = decide(route, {
  input: [{ role: 'user', content: 'I was charged twice.' }],
  model: () => new TypeSafeClassifier({ model: 'jev-1.16.0' }),
});

type Answers = NonNullable<Awaited<typeof fromInstance>['answers']>;
export type ChoiceNarrows = Assert<Equal<Answers['topic']['choice'], 'billing' | 'bug'>>;
export type YesNoIsProbability = Assert<Equal<Answers['urgent']['probability'], number>>;

export async function chosen(): Promise<'billing' | 'bug' | undefined> {
  const { answers } = await fromFactory;
  if (!answers) return undefined;
  // @ts-expect-error 'refund' is not one of the declared option ids
  const wrong: typeof answers.topic.choice = 'refund';
  void wrong;
  return answers.topic.choice;
}

// The decisions channel is a channel of a real LangGraph state.
const State = Annotation.Root({ ...MessagesAnnotation.spec, ...decisionsChannel() });
export type DecisionsAreRecords = Assert<Equal<(typeof State.State)['decisions'], DecisionRecord[]>>;
export async function node(): Promise<typeof State.Update> {
  const { record } = await fromInstance;
  return { decisions: [record] };
}
