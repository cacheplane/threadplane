import { expect, it } from 'vitest';
import { createA2uiTextSnapshot } from './a2ui-text.js';

it('keeps array brackets in a formatted choice summary and strips link targets', () => {
  const node = createA2uiTextSnapshot(
    'choice=["opt_a"] [Help](https://example.invalid)'
  ).root?.children[0];
  if (node?.type !== 'paragraph') throw Error('Expected paragraph');
  expect(
    node.children.map((c) => (c.type === 'text' ? c.text : c.type)).join('')
  ).toBe('choice=["opt_a"] Help');
});
