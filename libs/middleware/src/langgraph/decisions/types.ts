/**
 * Structural copies of the neutral decision types in `@threadplane/core`.
 * This package has no `@threadplane/*` dependency, so the shapes are declared
 * here and `core-parity.type-test.ts` asserts they stay in step.
 */

/** A closed question a decision model answers. */
export type DecisionQuestion =
  | {
      readonly type: 'yesNo';
      readonly ask: string;
      readonly yes?: string;
      readonly no?: string;
    }
  | {
      readonly type: 'choice';
      readonly ask: string;
      readonly options: Readonly<Record<string, string>>;
    }
  | {
      readonly type: 'score';
      readonly ask: string;
      readonly levels: readonly string[];
    };

/** A decision model's answer to one question, in neutral form. */
export type DecisionAnswer =
  | { readonly type: 'yesNo'; readonly probability: number }
  | {
      readonly type: 'choice';
      readonly choice: string;
      readonly probabilities: Readonly<Record<string, number>>;
      readonly confidence?: number;
    }
  | {
      readonly type: 'score';
      readonly score: number;
      /** Keyed by the zero-based level positions as strings (`"0"` is the lowest level). */
      readonly probabilities: Readonly<Record<string, number>>;
      readonly confidence?: number;
    };

/** What a decision's policy did with the answers. */
export interface DecisionOutcome {
  readonly status: 'acted' | 'suggested' | 'abstained' | 'failed';
  readonly selected?: readonly string[];
  readonly reason?: string;
}

/** One recorded model decision (core's `AgentDecision`). */
export interface DecisionRecord {
  readonly id: string;
  readonly name: string;
  readonly version?: string;
  readonly site: 'run' | 'client';
  readonly answers: Readonly<Record<string, DecisionAnswer>>;
  readonly outcome: DecisionOutcome;
  readonly model?: string;
  readonly requestId?: string;
  readonly latencyMs?: number;
  readonly inputTokens?: number;
  readonly at: string;
  readonly messageId?: string;
  readonly toolCallId?: string;
  readonly questions?: Readonly<Record<string, DecisionQuestion>>;
}

type AnswerOf<TQuestion> = TQuestion extends { readonly type: 'yesNo' }
  ? Extract<DecisionAnswer, { type: 'yesNo' }>
  : TQuestion extends {
      readonly type: 'choice';
      readonly options: Readonly<Record<infer TOption extends string, string>>;
    }
  ? {
      readonly type: 'choice';
      readonly choice: TOption;
      readonly probabilities: Readonly<Record<string, number>>;
      readonly confidence?: number;
    }
  : TQuestion extends { readonly type: 'score' }
  ? Extract<DecisionAnswer, { type: 'score' }>
  : DecisionAnswer;

/** The answers a definition's `resolve` receives, keyed by question id. */
export type AnswersOf<TQuestions> = {
  readonly [K in keyof TQuestions]: AnswerOf<TQuestions[K]>;
};

/** The shape of core's `DecisionDefinition`, declared structurally. */
export interface DecisionDefinitionLike<
  TQuestions extends Record<string, DecisionQuestion> = Record<
    string,
    DecisionQuestion
  >
> {
  readonly name: string;
  readonly version?: string;
  readonly questions: TQuestions;
  readonly resolve?: (answers: AnswersOf<TQuestions>) => DecisionOutcome;
}

/**
 * Anything with a LangChain decision-model style `invoke`. Questions and
 * answers are LangChain's shapes, typed loosely so no decision-model package
 * is needed at compile time.
 */
export interface DecisionModel {
  invoke(
    request: { state: unknown; questions: Record<string, unknown> },
    config?: unknown
  ): Promise<{
    model?: string;
    answers: Record<string, unknown>;
    requestId?: string;
    usage?: unknown;
  }>;
}
