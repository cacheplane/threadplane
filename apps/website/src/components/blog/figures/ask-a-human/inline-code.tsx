import { Fragment, type ReactNode } from 'react';

/**
 * Renders a scenario string with its backtick spans as code, so copy stays a
 * whole literal in the scenario: "`interrupt()` inside the tool" becomes
 * <code>interrupt()</code> inside the tool. Shared by the batch's three
 * approval posts.
 */
export function InlineCode({ text }: { text: string }): ReactNode {
  return text
    .split('`')
    .map((part, index) => (index % 2 === 1 ? <code key={index}>{part}</code> : <Fragment key={index}>{part}</Fragment>));
}
