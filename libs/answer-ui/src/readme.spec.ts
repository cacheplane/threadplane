import { expect, test } from 'vitest';
import readme from '../README.md?raw';
import { messageInstructions } from './compiler-api';

test('the README says how long the instructions are, to a tenth', () => {
  const said = /one text of about ([\d,]+) characters/.exec(readme)?.[1].replace(',', '');
  const length = messageInstructions().length;
  expect(Math.abs(Number(said) - length), `it says ${said}, and they have ${length}`).toBeLessThan(length / 10);
});
