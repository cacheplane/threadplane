import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { CopyExample } from './CopyExample';

const track = vi.hoisted(() => vi.fn());
const writeText = vi.fn().mockResolvedValue(undefined);
vi.mock('../../lib/analytics/client', () => ({ track }));

beforeEach(() => {
  track.mockClear();
  Object.assign(navigator, { clipboard: { writeText } });
});

it.each([
  ['prompt', 'docs:prompt_copied', 'copy_prompt'],
  ['install command', 'marketing:install_command_copied', 'copy_install'],
] as const)('reports %s copies without sending the text', async (label, event, cta_id) => {
  render(<CopyExample label={label} text="private text" />);
  fireEvent.click(screen.getByRole('button', { name: 'Copy ' + label }));
  await screen.findByRole('button', { name: 'Copied' });
  expect(track.mock.calls).toEqual([[event, { surface: 'library_landing', cta_id }]]);
});

it('does not count manual selection after the clipboard rejects the write', async () => {
  writeText.mockRejectedValueOnce(new Error('blocked'));
  render(<CopyExample label="prompt" text="private text" />);
  fireEvent.click(screen.getByRole('button', { name: 'Copy prompt' }));
  await screen.findByRole('textbox');
  expect(track).not.toHaveBeenCalled();
});
