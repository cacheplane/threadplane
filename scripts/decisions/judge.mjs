// Pure check of a thread's state values for the deployed `decisions` example.
// Plain JavaScript so the node:test spec and the tsx-run script share it with
// no loader (Node 22 and 24 both load it as is). No network or file access.

const DECISION_NAME = 'choose-components';
const BODY_LIMIT = 500;
const PASSING_STATUSES = new Set(['acted', 'abstained']);

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const fail = (message) => ({ ok: false, message });

/**
 * @param {unknown} values the thread state values
 * @returns {{ ok: true } | { ok: false, message: string }}
 */
export function judge(values) {
  const decisions = isObject(values) ? values['decisions'] : undefined;
  if (!Array.isArray(decisions)) {
    return fail('thread state has no `decisions` list');
  }
  if (decisions.length !== 1) {
    return fail(`expected exactly 1 decision record, found ${decisions.length}`);
  }
  const record = decisions[0];
  if (!isObject(record) || typeof record['name'] !== 'string' || !isObject(record['outcome'])) {
    return fail('the decision record is malformed (needs a name and an outcome)');
  }
  if (record['name'] !== DECISION_NAME) {
    return fail(`expected a record named ${DECISION_NAME}, found ${JSON.stringify(record['name'])}`);
  }
  const status = record['outcome']['status'];
  if (status === 'failed') {
    const reason = record['outcome']['reason'];
    return fail(`the decision failed (reason: ${typeof reason === 'string' ? reason : 'none given'})`);
  }
  if (typeof status !== 'string' || !PASSING_STATUSES.has(status)) {
    return fail(`expected outcome.status acted or abstained, found ${JSON.stringify(status)}`);
  }
  const model = record['model'];
  if (typeof model !== 'string' || !model.startsWith('jev-')) {
    return fail(`expected a model starting with jev-, found ${JSON.stringify(model)}`);
  }
  return { ok: true };
}

/**
 * A response body cut to about 500 characters, so an HTML error page or a
 * state dump does not flood a terminal or a CI log.
 *
 * @param {string} text
 * @param {number} [limit]
 * @returns {string}
 */
export function truncate(text, limit = BODY_LIMIT) {
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}… (${text.length - limit} more characters)`;
}

/**
 * The error a `runs/wait` body reports, or undefined when it reports none.
 * A run that errors can still answer 200, with the error under `__error__`.
 *
 * @param {unknown} body the parsed `runs/wait` response
 * @returns {string | undefined}
 */
export function runError(body) {
  if (!isObject(body) || !Object.hasOwn(body, '__error__')) return undefined;
  const error = body['__error__'];
  if (isObject(error)) {
    const name = typeof error['error'] === 'string' ? error['error'] : 'error';
    const message = typeof error['message'] === 'string' ? `: ${error['message']}` : '';
    return truncate(`${name}${message}`);
  }
  return truncate(typeof error === 'string' ? error : JSON.stringify(error) ?? 'error');
}
