import { readFileSync } from 'node:fs';
import { agent } from '@b4run/sdk';

export default agent({
  model: 'gpt-5.4-mini',
  maxOutputTokens: 4000,
  systemPrompt: readFileSync('instructions.txt', 'utf8'),
});
