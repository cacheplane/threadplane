// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BeforeAfter } from './BeforeAfter';

describe('BeforeAfter', () => {
  it('labels both panels', () => {
    render(<BeforeAfter beforeLabel="Friday" afterLabel="With the picker" before={<p>one</p>} after={<p>two</p>} />);
    expect(screen.getByRole('group', { name: 'Friday' }).textContent).toContain('one');
    expect(screen.getByRole('group', { name: 'With the picker' }).textContent).toContain('two');
  });
});
