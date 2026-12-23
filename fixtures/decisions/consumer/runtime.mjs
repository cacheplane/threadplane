// Runs every case of fixtures/decisions/records.json through `decide` with a
// real TypeSafeClassifier, which reads TYPESAFE_API_KEY and TYPESAFE_BASE_URL
// from the environment. Prints one JSON line per case:
//   { "case", "record" }
// A failed outcome is data for the caller to judge; this exits non-zero only
// when it cannot run at all.
import { readFileSync } from 'node:fs';
import { TypeSafeClassifier } from '@langchain/typesafe';
import { decide } from '@threadplane/middleware/langgraph';

const recordsPath = process.argv[2];
if (!recordsPath) throw new Error('usage: node runtime.mjs <records.json>');
const { cases } = JSON.parse(readFileSync(recordsPath, 'utf8'));

for (const testCase of cases) {
  const { record } = await decide(testCase.definition, {
    input: testCase.input,
    model: () => new TypeSafeClassifier({ model: 'jev-1.16.0' }),
    // Generous, so a cold call on a loaded machine cannot turn a miss into a timeout.
    timeoutMs: 30_000,
  });
  console.log(JSON.stringify({ case: testCase.name, record }));
}
