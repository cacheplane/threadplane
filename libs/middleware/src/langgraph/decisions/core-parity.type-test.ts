/* eslint @typescript-eslint/no-unused-vars: "off" */
import type {
  AgentDecision,
  DecisionAnswer as CoreAnswer,
  DecisionOutcome as CoreOutcome,
  DecisionQuestion as CoreQuestion,
} from '@threadplane/core';
import type { AnswersOf as CoreAnswersOf, DecisionDefinition } from '@threadplane/core/decisions';
import type { Assert, Equal } from './type-assert.type-test.js';
import type {
  AnswersOf,
  DecisionAnswer,
  DecisionDefinitionLike,
  DecisionOutcome,
  DecisionQuestion,
  DecisionRecord,
} from './types.js';

// Exact equality, so dropping or adding an optional member on either side fails.
export type RecordsMatch = Assert<Equal<DecisionRecord, AgentDecision>>;
export type AnswersMatch = Assert<Equal<DecisionAnswer, CoreAnswer>>;
export type QuestionsMatch = Assert<Equal<DecisionQuestion, CoreQuestion>>;
export type OutcomesMatch = Assert<Equal<DecisionOutcome, CoreOutcome>>;
export type DefinitionsMatch = Assert<Equal<DecisionDefinitionLike, DecisionDefinition>>;

// The typed answers `resolve` receives agree for every question kind.
type Questions = {
  readonly y: { readonly type: 'yesNo'; readonly ask: string };
  readonly c: {
    readonly type: 'choice';
    readonly ask: string;
    readonly options: { readonly a: string; readonly b: string };
  };
  readonly s: { readonly type: 'score'; readonly ask: string; readonly levels: readonly string[] };
};
export type AnswersOfMatch = Assert<Equal<AnswersOf<Questions>, CoreAnswersOf<Questions>>>;
export type DefinitionsOfMatch = Assert<
  Equal<DecisionDefinitionLike<Questions>, DecisionDefinition<Questions>>
>;
