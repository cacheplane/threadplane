import { describe, expect, it } from 'vitest';
import { ɵROOT_TOKEN_STYLES as ROOT_STYLES } from '@threadplane/angular/chat/shared';

describe('shared disclosure header', () => {
  it('draws a visible focus ring for keyboard focus', () => {
    expect(ROOT_STYLES).toMatch(
      /\.tp-fold:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--tplane-chat-focus-ring\)/,
    );
  });

  it('uses a 26px pill and a 44px touch target', () => {
    expect(ROOT_STYLES).toMatch(/\.tp-fold\s*\{[^}]*min-height: 26px/);
    expect(ROOT_STYLES).toMatch(/@media \(pointer: coarse\).*min-height: 44px/);
  });
});
