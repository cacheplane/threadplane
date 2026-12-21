/* eslint @typescript-eslint/no-unused-vars: "off" */
import type * as Contracts from '../contracts/decision.js';
import type {
  AgentDecision,
  AnswersOf,
  DecisionAnswer,
  DecisionOutcome,
  DecisionQuestion,
} from './index.js';
import { choice, defineDecision, score, yesNo } from './index.js';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Assert<T extends true> = T;

defineDecision({
  name: 'route',
  questions: {
    kind: choice('q', { a: '', b: '' }),
    urgent: yesNo('q'),
    depth: score('q', ['lo', 'hi']),
  },
  resolve: (answers) => {
    const { kind, urgent, depth } = answers;
    type Kind = typeof kind.choice;
    type Urgent = typeof urgent.probability;
    type Depth = typeof depth.score;
    const checks: [Assert<Equal<Kind, 'a' | 'b'>>, Assert<Equal<Urgent, number>>, Assert<Equal<Depth, number>>] = [true, true, true];
    void checks;
    return { status: 'abstained' };
  },
});

export type AnswerKeys = Assert<Equal<keyof AnswersOf<{ x: ReturnType<typeof yesNo> }>, 'x'>>;

// A node author can import every decision type from `@threadplane/core/decisions`.
export type RecordExported = Assert<Equal<AgentDecision, Contracts.AgentDecision>>;
export type AnswerExported = Assert<Equal<DecisionAnswer, Contracts.DecisionAnswer>>;
export type OutcomeExported = Assert<Equal<DecisionOutcome, Contracts.DecisionOutcome>>;
export type QuestionExported = Assert<Equal<DecisionQuestion, Contracts.DecisionQuestion>>;
