import { readFileSync } from 'node:fs';
import { agent } from '@b4run/sdk';

export default agent({
  // Faster and cheaper: 'gpt-5.4-mini', but check the numbers it states.
  model: 'gpt-6.3-astra',
  // Reasoning counts towards this too.
  maxOutputTokens: 8000,
  systemPrompt: readFileSync('instructions.txt', 'utf8'),
});
