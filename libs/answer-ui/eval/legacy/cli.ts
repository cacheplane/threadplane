/** Repository-only export for historical Python/TypeScript comparisons. */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { capabilityCatalog, messageInstructions } from './index.js';

const { values: args } = parseArgs({
  options: {
    catalog: { type: 'boolean' },
    message: { type: 'boolean' },
    turns: { type: 'string' },
    'previous-block': { type: 'boolean' },
    'model-intent': { type: 'boolean' },
    'agent-intent': { type: 'boolean' },
  },
});
if (Object.keys(args).length === 1 && args.catalog) {
  console.log(JSON.stringify(capabilityCatalog));
} else if (Object.keys(args).length === 1 && args.message) {
  console.log(messageInstructions());
} else if (args.turns && !args.message && !args.catalog &&
    !(args['model-intent'] && args['agent-intent'])) {
  const source = readFileSync(args.turns === '-' ? 0 : args.turns, 'utf8');
  const invalid = 'Expected a JSON array of user messages.';
  let turns: unknown;
  try {
    turns = JSON.parse(source);
  } catch {
    throw Error(invalid);
  }
  if (!Array.isArray(turns) || !turns.every(q => typeof q === 'string')) throw Error(invalid);
  console.log(messageInstructions(turns, {
    previousBlock: args['previous-block'],
    intent: args['agent-intent'] ? 'agent' : args['model-intent'] ? 'model' : 'rules',
  }));
} else {
  throw Error('Choose --message, --catalog or --turns <file|->.');
}
