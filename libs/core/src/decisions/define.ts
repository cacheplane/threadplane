import type {
  DecisionAnswer,
  DecisionOutcome,
  DecisionQuestion,
} from '../contracts/decision.js';

/** A question the decision model answers with yes or no. */
export interface YesNoQuestion {
  readonly type: 'yesNo';
  readonly ask: string;
  readonly yes?: string;
  readonly no?: string;
}

/** A question the decision model answers by picking one of the listed options. */
export interface ChoiceQuestion<TOption extends string = string> {
  readonly type: 'choice';
  readonly ask: string;
  readonly options: Readonly<Record<TOption, string>>;
}

/** A question the decision model answers with a level on an ordered scale. */
export interface ScoreQuestion {
  readonly type: 'score';
  readonly ask: string;
  readonly levels: readonly string[];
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

/** A named, versioned set of questions and the policy that turns their answers into an outcome. */
export interface DecisionDefinition<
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

/** A yes/no question. Criteria give both the yes and the no, or neither. */
export function yesNo(
  ask: string,
  criteria?: { readonly yes: string; readonly no: string }
): YesNoQuestion {
  return criteria
    ? { type: 'yesNo', ask, yes: criteria.yes, no: criteria.no }
    : { type: 'yesNo', ask };
}

/** A question with one answer from `options` (id to description). */
export function choice<const T extends Record<string, string>>(
  ask: string,
  options: T
): ChoiceQuestion<keyof T & string> {
  return { type: 'choice', ask, options };
}

/** A question answered on an ordered scale of `levels`. */
export function score(ask: string, levels: readonly string[]): ScoreQuestion {
  return { type: 'score', ask, levels };
}

function invalid(message: string): never {
  throw new TypeError(`defineDecision: ${message}`);
}

/**
 * Ids that are canonical non-negative integers ("0", "12"). JavaScript objects
 * put such keys first in ascending order, whatever order they were written
 * in, so with them the two languages would send questions and options to the
 * model, and order `selected`, differently.
 */
const WHOLE_NUMBER = /^(0|[1-9][0-9]*)$/;

function validateQuestion(id: string, question: DecisionQuestion): void {
  if (question.type === 'yesNo') {
    if ((question.yes === undefined) !== (question.no === undefined)) {
      invalid(`question "${id}" must give both yes and no, or neither`);
    }
  } else if (question.type === 'choice') {
    const optionIds = Object.keys(question.options);
    const count = optionIds.length;
    if (count < 1 || count > 255) {
      invalid(`question "${id}" needs 1 to 255 options, got ${count}`);
    }
    for (const optionId of optionIds) {
      if (WHOLE_NUMBER.test(optionId)) {
        invalid(`question "${id}" option id "${optionId}" is a whole number; ids must not be whole numbers`);
      }
    }
  } else if (question.type === 'score') {
    const count = question.levels.length;
    if (count < 2 || count > 10) {
      invalid(`question "${id}" needs 2 to 10 levels, got ${count}`);
    }
  } else {
    const type: unknown = (question as { type?: unknown }).type;
    invalid(`question "${id}" has unknown type "${String(type)}"; expected yesNo, choice or score`);
  }
}

/**
 * Declares a decision: a name, closed questions and an optional `resolve`
 * policy. Returns the definition unchanged after validating it; nothing here
 * calls a model.
 */
export function defineDecision<
  const TQuestions extends Record<string, DecisionQuestion>
>(
  definition: DecisionDefinition<TQuestions>
): DecisionDefinition<TQuestions> {
  if (typeof definition.name !== 'string' || definition.name === '') {
    invalid('name must be a non-empty string');
  }
  const ids = Object.keys(definition.questions);
  if (ids.length === 0) invalid('a decision needs at least one question');
  for (const id of ids) {
    if (id === '' || id.includes('.')) {
      invalid(`question id "${id}" must be non-empty and contain no dot`);
    }
    if (WHOLE_NUMBER.test(id)) {
      invalid(`question id "${id}" is a whole number; ids must not be whole numbers`);
    }
    validateQuestion(id, definition.questions[id]);
  }
  return definition;
}
