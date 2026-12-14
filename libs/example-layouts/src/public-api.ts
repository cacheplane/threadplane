import { installEmbeddedTheme } from './lib/install-embedded-theme';

export { ExampleChatLayoutComponent } from './lib/example-chat-layout.component';
export { ExampleSplitLayoutComponent } from './lib/example-split-layout.component';
export { ExampleTranscriptDirective } from './lib/example-transcript.directive';
export { installEmbeddedTheme } from './lib/install-embedded-theme';

/*
 * Auto-install theme sync on module evaluation.
 *
 * Every cockpit example app imports at least one symbol from this
 * library (a layout component, typically). The act of importing
 * evaluates this module and triggers the side effect below — so apps'
 * `main.ts` files stay free of cockpit-specific boilerplate.
 *
 * Standalone, `installEmbeddedTheme()` follows `?theme=light|dark` or the
 * browser's `prefers-color-scheme`. In an iframe it starts dark and takes
 * the theme from the host's `tplane:theme` messages (cockpit's
 * `<ThemedFrame>`). Standalone it posts its theme request to itself,
 * which is harmless.
 *
 * Guarded on `typeof document` so SSR doesn't crash.
 */
if (typeof document !== 'undefined') {
  installEmbeddedTheme();
}
