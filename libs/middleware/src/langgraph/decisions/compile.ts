import type { DecisionAnswer, DecisionQuestion } from './types.js';

type Plain = Record<string, unknown>;

function isPlain(value: unknown): value is Plain {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Sets `key` as an own property. Plain assignment of `__proto__` sets the
 * object's prototype instead, which would drop a question or answer with that
 * id from what is sent to the model and from the record.
 */
export function setOwn<T>(target: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

/** Compiles neutral questions to the LangChain decision-model question shape. */
export function compileQuestions(
  questions: Record<string, DecisionQuestion>
): Record<string, unknown> {
  const compiled: Record<string, unknown> = {};
  for (const [id, question] of Object.entries(questions)) {
    if (question.type === 'yesNo') {
      setOwn(
        compiled,
        id,
        question.yes !== undefined && question.no !== undefined
          ? {
              type: 'noul',
              instructions: question.ask,
              criteria: { true: question.yes, false: question.no },
            }
          : { type: 'noul', instructions: question.ask }
      );
    } else if (question.type === 'choice') {
      setOwn(compiled, id, {
        type: 'choice',
        instructions: question.ask,
        criteria: question.options,
      });
    } else {
      setOwn(compiled, id, {
        type: 'score',
        instructions: question.ask,
        criteria: question.levels,
      });
    }
  }
  return compiled;
}

function fail(id: string, why: string): never {
  throw new Error(`Decision answer for question "${id}" ${why}`);
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** A confidence that is not a finite number is treated as absent. */
function optionalConfidence(raw: Plain): { confidence?: number } {
  return isFiniteNumber(raw['confidence']) ? { confidence: raw['confidence'] } : {};
}

function probabilitiesOf(id: string, raw: Plain): Record<string, number> {
  const probabilities = raw['probabilities'];
  if (!isPlain(probabilities)) fail(id, 'has no probabilities');
  for (const [key, value] of Object.entries(probabilities)) {
    if (!isFiniteNumber(value)) {
      fail(id, `has a probability for "${key}" that is not a finite number`);
    }
  }
  return probabilities as Record<string, number>;
}

/**
 * Maps LangChain answers back to neutral answers, in the order of the
 * definition's questions. Answers for ids the definition does not declare are
 * ignored. Throws when an id is missing, an answer has the wrong type, a
 * choice is not one of the declared options, or a probability, an option or
 * level probability, or a score is not a finite number.
 */
export function readAnswers(
  questions: Record<string, DecisionQuestion>,
  answers: Record<string, unknown>
): Record<string, DecisionAnswer> {
  const result: Record<string, DecisionAnswer> = {};
  for (const [id, question] of Object.entries(questions)) {
    const raw = Object.prototype.hasOwnProperty.call(answers, id)
      ? answers[id]
      : undefined;
    if (!isPlain(raw)) fail(id, 'is missing');
    if (question.type === 'yesNo') {
      if (raw['type'] !== 'noul') fail(id, `has type "${String(raw['type'])}", expected "noul"`);
      if (!isFiniteNumber(raw['noul'])) fail(id, 'has no finite numeric noul');
      setOwn(result, id, { type: 'yesNo', probability: raw['noul'] });
    } else if (question.type === 'choice') {
      if (raw['type'] !== 'choice') fail(id, `has type "${String(raw['type'])}", expected "choice"`);
      const picked = raw['choice'];
      if (
        typeof picked !== 'string' ||
        !Object.prototype.hasOwnProperty.call(question.options, picked)
      ) {
        fail(id, `chose "${String(picked)}", which is not a declared option`);
      }
      setOwn(result, id, {
        type: 'choice',
        choice: picked,
        probabilities: probabilitiesOf(id, raw),
        ...optionalConfidence(raw),
      });
    } else {
      if (raw['type'] !== 'score') fail(id, `has type "${String(raw['type'])}", expected "score"`);
      if (!isFiniteNumber(raw['score'])) fail(id, 'has no finite numeric score');
      setOwn(result, id, {
        type: 'score',
        score: raw['score'],
        probabilities: probabilitiesOf(id, raw),
        ...optionalConfidence(raw),
      });
    }
  }
  return result;
}
