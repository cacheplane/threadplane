// libs/angular/chat/shared/src/chat-tokens.ts
import { CHAT_DISCLOSURE_STYLES, CHAT_TOOL_DATA_STYLES } from './chat-disclosure.styles';

// Every chat app loads this stylesheet up front, so a block writes its tokens
// without the prefix they share: `bg:` declares `--tplane-chat-bg:`. A name
// written with its dashes stays as it is.
function declare(tokens: string, prefix = 'tplane-chat'): string {
  return tokens.replace(/^ +(?=[a-z])/gm, `$&--${prefix}-`);
}

// Both schemes inherit their own accent colors.
// Monogram backgrounds are derived from the source and stay dark in both themes.
const WEB_CITATION_COLORS = `citation-monogram-fg: #ffffff;
  citation-type-web-fg: var(--tplane-chat-citation-accent);
  citation-type-web-bg: var(--tplane-chat-citation-accent-soft);
  citation-type-web-border: var(--tplane-chat-citation-accent-border);`;

// Chat and A2UI use the same defaults but keep independent public overrides.
// An explicit theme must also work inside a page with fixed, opposite --ds-* colors.
function palette(dark: boolean, pinned = false): string {
  function color(role: string, light: string, night: string): string {
    const value = dark ? night : light;
    return pinned ? value : `var(--ds-${role}, ${value})`;
  }
  const surface = color('surface', '#ffffff', '#15253e');
  const tint = color('surface-tinted', '#f6f7f9', '#1b2e4d');
  const text = color('text-primary', '#0a0a0a', '#f5f5f5');
  const secondary = color('text-secondary', '#464646', '#c8c8c8');
  const primary = color('accent', '#15253e', '#ffaf00');
  const inverted = color('text-inverted', '#ffffff', '#0a0a0a');
  const contrast = pinned ? inverted : `var(--ds-accent-contrast, ${inverted})`;
  const scheme = dark ? 'dark' : 'light';
  const border = color('border', '#e7e9ed', '#ffffff1f');
  const strong = color('border-strong', '#c8ced8', '#ffffff33');
  return declare(`
  internal-scheme: ${scheme};
  bg: ${color('canvas', '#ffffff', '#0b1622')};
  surface: ${surface};
  surface-alt: ${tint};
  primary: ${primary};
  on-primary: ${contrast};
  text: ${text};
  text-muted: ${color('text-muted', '#5b626d', '#a0a0a0')};
  separator: ${border};
  muted: ${strong};
  focus-ring: var(--tplane-chat-primary);
  search-accent: var(--ds-signal, #ffaf00);
  shadow-sm: var(--tplane-chat-elevation-float);
  shadow-md: var(--tplane-chat-elevation-float);
  shadow-lg: var(--tplane-chat-elevation-float);
  --a2ui-focus-ring-color: var(--tplane-chat-focus-ring);
  --a2ui-internal-scheme: ${scheme};
  --a2ui-primary: ${primary};
  --a2ui-on-primary: ${contrast};
  --a2ui-primary-hover: ${color('accent-hover', '#0e1b2e', '#ffc233')};
  --a2ui-secondary: ${secondary};
  --a2ui-on-secondary: ${inverted};
  --a2ui-surface: ${surface};
  --a2ui-on-surface: ${text};
  --a2ui-surface-variant: ${tint};
  --a2ui-on-surface-variant: ${secondary};
  --a2ui-outline: ${border};
  --a2ui-outline-variant: ${strong};
  --a2ui-on-error: ${dark ? '#0a0a0a' : '#ffffff'};
  --a2ui-elevation-0: none;
  --a2ui-elevation-1: none;
  --a2ui-card-bg: var(--a2ui-surface);
  --a2ui-input-bg: var(--a2ui-surface);
  --a2ui-input-text: var(--a2ui-on-surface);
  --a2ui-label: var(--a2ui-on-surface-variant);
  --a2ui-caption: var(--a2ui-on-surface-variant);
  --a2ui-border: var(--a2ui-outline);
`);
}

// Keep design notes outside the stylesheet shipped to every chat.
// On the light error background #dc2626 measured 4.41:1 for 14px alert text.
// #b91c1c reaches 5.9:1 there and 6.4:1 on white. White text on a destructive
// fill has 4.8:1 contrast. Success text uses #15803d for at least 4.5:1 on
// light surfaces. The base green (3.3:1 on white) is for icons.
const LIGHT_TOKENS = /* @__PURE__ */ declare(`
  error-bg: #fef2f2;
  error-border: #fecaca;
  error-text: #b91c1c;
  destructive: #dc2626;
  on-destructive: #ffffff;
  warning-bg: #fffbeb;
  warning-text: #b45309;
  warning-border: #fde68a;
  success: #16a34a;
  success-bg: #f0fdf4;
  success-border: #bbf7d0;
  success-text: #15803d;
  elevation-float: 0 1px 2px rgb(0 0 0 / .04), 0 6px 16px rgb(0 0 0 / .08);
  scrim: rgb(0 0 0 / .32);
  --a2ui-error: #b91c1c;
  --a2ui-scrim: rgba(0, 0, 0, 0.4);
  --a2ui-elevation-2: 0 2px 4px rgba(0, 0, 0, 0.08);
  --a2ui-elevation-3: 0 4px 8px rgba(0, 0, 0, 0.10);
  --a2ui-elevation-4: 0 8px 16px rgba(0, 0, 0, 0.14);
  --a2ui-elevation-5: 0 16px 32px rgba(0, 0, 0, 0.18);
  citation-accent: #1d4ed8;
  citation-accent-soft: #eaf1fd;
  citation-accent-border: #c9def8;
  ${WEB_CITATION_COLORS}
  citation-type-file-fg: #2f684c;
  citation-type-file-bg: #edf7f1;
  citation-type-file-border: #c8e4d2;
  citation-type-app-fg: #7a4d12;
  citation-type-app-bg: #fff5e3;
  citation-type-app-border: #f0d69f;
  citation-type-memory-fg: #67508f;
  citation-type-memory-bg: #f3effb;
  citation-type-memory-border: #ddd2f1;
  citation-type-generic-fg: #526071;
  citation-type-generic-bg: #f4f6f8;
  citation-type-generic-border: #dfe5ec;
  citation-marker-bg: #f1f2f4;
  citation-marker-border: var(--tplane-chat-separator);
  citation-marker-fg: #4b5563;
`);

const DARK_TOKENS = /* @__PURE__ */ declare(`
  error-bg: rgb(45, 21, 21);
  error-border: #dc2626;
  error-text: #fca5a5;
  destructive: #ef4444;
  on-destructive: #0a0a0a;
  warning-bg: rgb(45, 35, 21);
  warning-text: #fbbf24;
  warning-border: #92400e;
  success: #4ade80;
  success-text: #4ade80;
  success-bg: rgb(20, 45, 28);
  success-border: #166534;
  elevation-float: 0 1px 2px rgb(0 0 0 / .4), 0 8px 24px rgb(0 0 0 / .5);
  scrim: rgb(0 0 0 / .6);
  --a2ui-error: #fca5a5;
  --a2ui-scrim: rgba(0, 0, 0, 0.6);
  --a2ui-elevation-2: 0 2px 4px rgba(0, 0, 0, 0.35);
  --a2ui-elevation-3: 0 4px 8px rgba(0, 0, 0, 0.4);
  --a2ui-elevation-4: 0 8px 16px rgba(0, 0, 0, 0.45);
  --a2ui-elevation-5: 0 16px 32px rgba(0, 0, 0, 0.5);
  citation-accent: #6ea8ff;
  citation-accent-soft: rgba(79, 141, 245, 0.16);
  citation-accent-border: rgba(79, 141, 245, 0.38);
  ${WEB_CITATION_COLORS}
  citation-type-file-fg: #8bd3a9;
  citation-type-file-bg: rgba(47, 104, 76, 0.20);
  citation-type-file-border: rgba(139, 211, 169, 0.32);
  citation-type-app-fg: #f2c36f;
  citation-type-app-bg: rgba(122, 77, 18, 0.22);
  citation-type-app-border: rgba(242, 195, 111, 0.34);
  citation-type-memory-fg: #c4b5fd;
  citation-type-memory-bg: rgba(103, 80, 143, 0.26);
  citation-type-memory-border: rgba(196, 181, 253, 0.32);
  citation-type-generic-fg: #c9ccd1;
  citation-type-generic-bg: rgba(255,255,255,0.08);
  citation-type-generic-border: rgba(255,255,255,0.14);
  citation-marker-bg: rgba(255, 255, 255, 0.08);
  citation-marker-border: var(--tplane-chat-separator);
  citation-marker-fg: #c9ccd1;
`);

// The small radius serves inline code, source icons and task boxes. The
// popup and its launcher share the horizontal offset from the viewport.
const GEOMETRY_TOKENS = /* @__PURE__ */ declare(`
  radius-bubble: var(--ds-radius-xl, 16px);
  radius-input: var(--ds-radius-xl, 16px);
  radius-card: var(--ds-radius-lg, 12px);
  radius-menu: var(--ds-radius-lg, 12px);
  radius-sheet: var(--ds-radius-xl, 16px);
  radius-sm: var(--ds-radius-sm, 6px);
  radius-button: var(--ds-radius-md, 8px);
  radius-launcher: var(--ds-radius-full, 999px);
  launcher-offset-x: 1rem;
  launcher-offset-y: 1rem;
  popup-height: 600px;
  max-width: 48rem;
  citation-radius: var(--ds-radius-sm, 6px);
`);

const MOTION_TOKENS = /* @__PURE__ */ declare(`
  activity-signal: var(--ds-signal, #ffaf00);
  motion-duration: 150ms;
  motion-duration-slow: 250ms;
  motion-ease: cubic-bezier(0.22, 1, 0.36, 1);
`);

const TYPOGRAPHY_TOKENS = /* @__PURE__ */ declare(`
  font-family: var(--ds-font-sans, "Hanken Grotesk", system-ui, -apple-system, sans-serif);
  font-mono: var(--ds-font-mono, "JetBrains Mono", ui-monospace, monospace);
  font-size: 1rem;
  font-size-sm: 0.875rem;
  font-size-xs: 0.75rem;
  line-height: 1.6;
  line-height-tight: 1.5;
`);

const SPACING_TOKENS = /* @__PURE__ */ declare(`
  space-1: var(--ds-space-1, 4px);
  space-2: var(--ds-space-2, 8px);
  space-3: var(--ds-space-3, 12px);
  space-4: var(--ds-space-4, 16px);
  space-5: var(--ds-space-5, 20px);
  space-6: var(--ds-space-6, 24px);
  space-8: var(--ds-space-8, 32px);
  edge-pad: var(--ds-space-4, 16px);
  input-gap: 0.75rem;
  sidenav-width-expanded: 280px;
  sidenav-width-collapsed: 56px;
  sidenav-width-drawer: 280px;
`);

// Overridable defaults, from the sidebar and popup scrims through menus,
// confirmation dialogs, the debug dock and drawer. Select and menu portals
// use the overlay container. Keep the drawer panel above its own backdrop.
const LAYER_TOKENS = /* @__PURE__ */ declare(`
  z-overlay-content: 30;
  z-drawer-scrim: 1000;
  z-drawer: 1001;
  z-modal-scrim: 1100;
  z-modal: 1101;
  z-overlay-container: 1060;
  z-sidenav: 100;
  z-menu-scrim: 59;
  z-menu: 60;
  z-confirm-scrim: 70;
  z-confirm: 71;
  z-a2ui-modal: 50;
  z-debug-pill: 990;
  z-debug-panel: 991;
`);

// Panels publish their edge via data attributes on <html>. Each panel
// reads only its peers' claims to avoid offsetting itself. Consumers that
// need the total occupied space read occupy-*. The dock sizes can be
// overridden independently for horizontal and vertical edges.
const EDGE_CLAIM_TOKENS = /* @__PURE__ */ declare(`
  occupy-top:    0px;
  occupy-right:  0px;
  occupy-bottom: 0px;
  occupy-left:   0px;
  sidebar-claim-right:  0px;
  debug-claim-top:      0px;
  debug-claim-right:    0px;
  debug-claim-bottom:   0px;
  debug-claim-left:     0px;
  debug-panel-size-h: 40vh;
  debug-panel-size-w: 420px;
`);

const KEYFRAMES = `
  @keyframes tplane-chat-spin {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
  }
  @keyframes tplane-chat-typing-dot {
    0%, 80%, 100% { transform: scale(0.5); opacity: 0.5; }
    40% { transform: scale(1); opacity: 1; }
  }
  @keyframes tplane-chat-pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.6; }
  }
  @keyframes tplane-chat-caret-blink {
    0%, 50% { opacity: 1; }
    50.01%, 100% { opacity: 0; }
  }
  @keyframes tplane-chat-caret-fade-in {
    from { opacity: 0; }
    to   { opacity: 1; }
  }
  @keyframes tplane-chat-welcome-mount {
    from { opacity: 0; transform: translateY(-8px); }
    to   { opacity: 1; transform: translateY(0); }
  }
`;

/**
 * Component-scoped styles. Imported into every chat component's `styles`
 * array. Carries only:
 *   - the host font, text color and scheme for native controls and
 *     embedded content using light-dark(). The page keeps its own scheme.
 *
 * Token *defaults* are NOT set on `:host` — they're set on `:root` via the
 * shared style element below (`ensureChatRootStyles()`). That shift is what
 * makes the documented `:root { --tplane-chat-*: ... }` consumer override
 * actually work, because direct-on-host token settings would shadow
 * inheritance regardless of CSS specificity.
 */
export const CHAT_HOST_TOKENS = `
  :host {
    color-scheme: var(--tplane-chat-internal-scheme);
    font-family: var(--tplane-chat-font-family);
    color: var(--tplane-chat-text);
  }
`;
// Note: @keyframes are NOT placed in CHAT_HOST_TOKENS. Angular's emulated
// view encapsulation scopes @keyframes names per-component, which can
// desynchronise from animation property references when styles are
// concatenated across helper strings. They're injected globally via
// ROOT_TOKEN_STYLES below so the names match what `animation: tplane-chat-*`
// references in component styles (which Angular leaves untouched).

/**
 * Elements that loop an animation indefinitely. Under reduced motion each
 * one gets `animation: none` plus a static, fully visible state, because
 * the shared `iteration-count: 1` rule alone would freeze it mid-loop,
 * which reads as a bug.
 *
 * Every entry must target a class that a chat component actually renders
 * with an infinite animation; `chat-tokens.spec.ts` scans the component
 * styles and fails if this list misses one or names a class that no
 * longer exists.
 */
export const REDUCED_MOTION_LOOP_SELECTORS: readonly string[] = [
  '.tp-activity-dot',
  '.chat-typing__dot',
  '.chat-scroll-bubble__dot',
  '.chat-message__caret',
  '.chat-genui-skeleton__row',
  '.chat-sidenav__debug-dot--streaming',
  '.chat-welcome__beacon',
  'chat-debug .launcher__dot--streaming',
];

/**
 * WCAG 2.3.3 — honor the OS-level "Reduce Motion" preference. Collapses
 * transitions and animations inside chat and A2UI surfaces without
 * changing motion elsewhere in the host application. The `!important`
 * flag intentionally overrides any inline `style="transition: ..."`
 * applied by future code — accessibility wins.
 *
 * Infinite-loop indicators (see `REDUCED_MOTION_LOOP_SELECTORS`) get
 * explicit `animation: none`.
 */
// Pure, so a bundler drops it when unused: an interpolated template literal
// alone counts as a side effect (it converts its parts to strings).
const REDUCED_MOTION_STYLES = /* @__PURE__ */ (() =>
  `
@media (prefers-reduced-motion: reduce) {
  :where(
    chat, chat-window, chat-popup, chat-sidebar, chat-sidenav, chat-thread-sidebar,
    chat-launcher-button, chat-thread-list, chat-project-list, chat-debug, chat-debug-panel,
    chat-timeline-slider, chat-message, chat-message-actions, chat-message-versions,
    chat-message-editor, chat-input, chat-suggestions, chat-welcome, chat-error,
    chat-scroll-bubble, chat-select, chat-typing-indicator, chat-genui-skeleton,
    chat-approval-card, chat-citations, chat-citations-card, chat-citation-preview,
    chat-streaming-md, chat-reasoning, chat-trace, chat-tool-activity,
    chat-tool-activity-group, chat-tool-calls, a2ui-surface, a2ui-v1-surface
  ) {
    &, &::before, &::after, *, *::before, *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      /* A nonzero duration starts inherited color transitions at every depth. */
      transition: none !important;
      scroll-behavior: auto !important;
    }
  }

  ${REDUCED_MOTION_LOOP_SELECTORS.join(',\n  ')} {
    animation: none !important;
    opacity: 1 !important;
  }

}
`)();

function typography(name: string, size: number, weight: number, lineHeight: number): string {
  const prefix = `typography-${name}`;
  return `${prefix}-size: ${size}px;
  ${prefix}-weight: ${weight};
  ${prefix}-line-height: ${lineHeight};`;
}

// Theme-independent spacing, type, shape, motion, focus and aliases.
const A2UI_INVARIANT_TOKENS = /* @__PURE__ */ declare(`
  spacing-1: var(--ds-space-1, 4px);
  spacing-2: var(--ds-space-2, 8px);
  spacing-3: var(--ds-space-3, 12px);
  spacing-4: var(--ds-space-4, 16px);
  spacing-5: var(--ds-space-6, 24px);
  spacing-6: var(--ds-space-8, 32px);
  spacing-7: var(--ds-space-10, 40px);
  ${typography('h1', 32, 700, 1.2)}
  ${typography('h2', 24, 600, 1.3)}
  ${typography('h3', 20, 600, 1.3)}
  ${typography('h4', 18, 600, 1.4)}
  ${typography('h5', 16, 500, 1.4)}
  ${typography('body', 14, 400, 1.5)}
  ${typography('caption', 12, 400, 1.4)}
  typography-label-size: 14px;
  typography-label-weight: 600;
  shape-extra-small: var(--ds-radius-sm, 6px);
  shape-small: var(--ds-radius-md, 8px);
  shape-medium: var(--ds-radius-lg, 12px);
  shape-large: var(--ds-radius-xl, 16px);
  shape-extra-large: var(--ds-radius-full, 999px);
  focus-ring-width: 2px;
  motion-duration-short: 100ms;
  motion-duration-medium: 200ms;
  motion-duration-long: 300ms;
  motion-easing-standard: cubic-bezier(0.2, 0, 0, 1);
  motion-easing-emphasized: cubic-bezier(0.2, 0, 0, 1.4);
`, 'a2ui');

// Pure, so a bundler drops it when unused: an interpolated template literal
// alone counts as a side effect (it converts its parts to strings).
/**
 * Token defaults written to `<head>` once on first chat-component
 * construction. Wrapped in `@layer tplane-chat` so the consumer's unlayered
 * `:root { --tplane-chat-*: ... }` rule beats the lib's defaults regardless
 * of source order — the standard CSS pattern for framework defaults.
 *
 * Theme switching:
 *   - `prefers-color-scheme: dark` → dark by default.
 *   - `[data-theme="dark"]` on `<html>` / `<body>` / any wrapper
 *     forces dark.
 *   - `[data-theme="light"]` forces light.
 */
export const ROOT_TOKEN_STYLES = /* @__PURE__ */ (() =>
  `
@layer tplane-chat {
  :root {
    ${palette(false)}
    ${LIGHT_TOKENS}
    ${GEOMETRY_TOKENS}
    ${MOTION_TOKENS}
    ${TYPOGRAPHY_TOKENS}
    ${SPACING_TOKENS}
    ${LAYER_TOKENS}
    ${EDGE_CLAIM_TOKENS}
    ${A2UI_INVARIANT_TOKENS}
  }
  @media (prefers-color-scheme: dark) {
    :root { ${palette(true)} ${DARK_TOKENS} }
  }
  :root[data-theme="light"],
  [data-theme="light"],
  :root[data-threadplane-chat-theme="light"],
  [data-threadplane-chat-theme="light"] { ${palette(false, true)} ${LIGHT_TOKENS} }
  :root[data-theme="dark"],
  [data-theme="dark"],
  :root[data-threadplane-chat-theme="dark"],
  [data-threadplane-chat-theme="dark"] { ${palette(true, true)} ${DARK_TOKENS} }
  :root[data-threadplane-chat-sidebar="open"] {
    --tplane-chat-sidebar-claim-right: var(--tplane-chat-sidebar-width-drawer, 28rem);
    --tplane-chat-occupy-right: var(--tplane-chat-sidebar-width-drawer, 28rem);
  }
  :root[data-threadplane-chat-debug="bottom"] {
    --tplane-chat-debug-claim-bottom: var(--tplane-chat-debug-panel-size-h, 40vh);
    --tplane-chat-occupy-bottom: var(--tplane-chat-debug-panel-size-h, 40vh);
  }
  :root[data-threadplane-chat-debug="right"] {
    --tplane-chat-debug-claim-right: var(--tplane-chat-debug-panel-size-w, 420px);
    --tplane-chat-occupy-right: var(--tplane-chat-debug-panel-size-w, 420px);
  }
  :root[data-threadplane-chat-debug="left"] {
    --tplane-chat-debug-claim-left: var(--tplane-chat-debug-panel-size-w, 420px);
    --tplane-chat-occupy-left: var(--tplane-chat-debug-panel-size-w, 420px);
  }
}
${KEYFRAMES}
@layer tplane-chat {
  ${CHAT_DISCLOSURE_STYLES}
  ${CHAT_TOOL_DATA_STYLES}
}
${REDUCED_MOTION_STYLES}
`)();

const STYLE_ELEMENT_ID = 'tplane-chat-root-tokens';

/**
 * Idempotent: appends a `<style id="tplane-chat-root-tokens">` to `<head>`
 * the first time it's called for a document. Subsequent calls are no-ops.
 *
 * Chat components call it through the chat runtime token when they are
 * created, so importing this package never touches the page. Pass the
 * application's document (Angular's `DOCUMENT`) to have the tokens rendered on
 * the server too; with no argument it uses the browser's document, and does
 * nothing where there is none. Pass Angular's `CSP_NONCE` too, or a strict
 * Content Security Policy blocks the element.
 */
export function ensureChatRootStyles(
  target: Document | undefined = typeof document === 'undefined'
    ? undefined
    : document,
  nonce?: string | null
): void {
  if (!target?.head) return;
  if (target.getElementById(STYLE_ELEMENT_ID)) return;
  const style = target.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  if (nonce) style.setAttribute('nonce', nonce);
  style.textContent = ROOT_TOKEN_STYLES;
  target.head.appendChild(style);
}
