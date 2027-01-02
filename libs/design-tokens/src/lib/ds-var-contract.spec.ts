import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

const TOKENS_CSS = resolve(__dirname, 'tokens.css');

// Keep the public palette even when a token has no current in-repo consumer.
const CONSUMER_REFERENCED = [
  '--ds-accent',
  '--ds-accent-border',
  '--ds-accent-glow',
  '--ds-accent-hover',
  '--ds-accent-surface',
  '--ds-alert',
  '--ds-border',
  '--ds-border-strong',
  '--ds-canvas',
  '--ds-font-diagram',
  '--ds-font-display',
  '--ds-font-mono',
  '--ds-font-sans',
  '--ds-ink',
  '--ds-radius-lg',
  '--ds-radius-md',
  '--ds-radius-sm',
  '--ds-radius-xl',
  '--ds-render-green',
  '--ds-scope',
  '--ds-shadow-lg',
  '--ds-shadow-md',
  '--ds-signal',
  '--ds-signal-strong',
  '--ds-surface',
  '--ds-surface-dim',
  '--ds-surface-tinted',
  '--ds-text-inverted',
  '--ds-text-muted',
  '--ds-text-primary',
  '--ds-text-secondary',
] as const;

const defined = new Set(
  [...readFileSync(TOKENS_CSS, 'utf-8').matchAll(/^\s*(--ds-[a-z0-9-]+):/gm)].map((m) => m[1]),
);

describe('--ds-* consumer contract', () => {
  it('defines every --ds-* name a cockpit or example app references', () => {
    const missing = CONSUMER_REFERENCED.filter((n) => !defined.has(n));
    expect(missing).toEqual([]);
  });
});

describe('no dangling --ds-* references', () => {
  // Existing exceptions in workspace.css and the generated whitepaper.
  const KNOWN_PRE_EXISTING = new Set([
    '--ds-surface-subtle',
    // The thirteen from whitepapers/chat-preview.html:
    '--ds-color-brand-primary',
    '--ds-color-feedback-error',
    '--ds-color-feedback-success',
    '--ds-color-surface-elevated',
    '--ds-color-surface-elevated-dark',
    '--ds-color-surface-sunken',
    '--ds-color-text-muted',
    '--ds-color-text-primary',
    '--ds-color-text-primary-dark',
    '--ds-font-family-body',
    '--ds-font-size-md',
    '--ds-line-height-normal',
    '--ds-spacing-base',
  ]);

  const CONSUMER_ROOTS = ['libs', 'apps', 'cockpit', 'examples'];

  const SELF = 'ds-var-contract.spec.ts';

  it('every --ds-* a consumer references is defined in tokens.css', async () => {
    const repoRoot = resolve(__dirname, '../../../..');
    // Match complete names only. Check interpolated chat tokens after expansion.
    const { ROOT_TOKEN_STYLES, CHAT_HOST_TOKENS } = await import(
      /* @vite-ignore */ resolve(repoRoot, 'libs/angular/chat/shared/src/chat-tokens.ts')
    );
    const found = execFileSync(
      'git',
      ['grep', '--untracked', '-hoE', 'var\\(--ds-[a-z0-9-]+([[:space:],)]|$)', '--', ...CONSUMER_ROOTS, `:!*${SELF}`],
      { cwd: repoRoot, encoding: 'utf-8' },
    );
    const css = [found, ROOT_TOKEN_STYLES, CHAT_HOST_TOKENS].join('\n');
    const referenced = new Set([...css.matchAll(/var\((--ds-[a-z0-9-]+)/g)].map((m) => m[1]));

    expect(referenced.size).toBeGreaterThan(5);
    const dangling = [...referenced]
      .filter((name) => !defined.has(name) && !KNOWN_PRE_EXISTING.has(name))
      .sort();
    expect(dangling).toEqual([]);
  });
});
