export const budgetFlags = {
  'dry-run': { type: 'boolean' },
  'max-calls': { type: 'string', multiple: true },
} as const;

/** Reserve the whole batch before concurrent workers can make a request. */
export function checkBudget(
  values: { 'dry-run'?: boolean; 'max-calls'?: string[] }, calls: number, description: string
) {
  console.log(`${description}, at most ${calls} model calls, excluding SDK retries.`);
  const limits = values['max-calls'];
  if (limits) {
    const [limit] = limits;
    if (limits.length !== 1 || !/^[1-9]\d*$/.test(limit) || !Number.isSafeInteger(Number(limit)))
      throw Error('Supply --max-calls once with a positive integer.');
    if (calls > Number(limit)) throw Error(`Up to ${calls} model calls would exceed --max-calls ${limit}.`);
  }
  if (values['dry-run']) {
    console.log('Dry run. No requests sent or output written.');
    return false;
  }
  if (!limits) throw Error('Paid collection requires --max-calls N.');
  if (!process.env['OPENAI_API_KEY']) throw Error('Paid collection requires OPENAI_API_KEY.');
  return true;
}
