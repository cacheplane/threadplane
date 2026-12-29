# Threadplane theme

Use the website as the visual reference. Define shared values in [the token sources](src/lib) so the site, isolated galleries and SDKs stay in sync.

| Change | Source | Consumers |
| --- | --- | --- |
| Brand colors, type, spacing, radius and shadow scales | [Base tokens](src/lib/base.ts) and their imports | Both themes |
| The meaning of a color | [Light](src/lib/light.ts) and [dark](src/lib/dark.ts) | Website, chat, A2UI and Answer UI |
| A CSS property available to hosts | [CSS variable map](src/lib/css-vars.ts) | Generated stylesheets and the runtime theme installer |
| Website gutters and page breakpoints | [Website layout](../../apps/website/src/styles/brand.css) | Website only |

Choose a role before choosing a value. For example, use `--ds-canvas` behind a conversation and `--ds-surface` for a card. Both are white in light mode. They separate into different shades of navy in dark mode. Keep `--ds-accent` paired with `--ds-accent-contrast`.

## Updating a shared value

1. Edit the source, then run `npx nx run design-tokens:generate-theme-css`. This writes Tailwind theme variables, plain light and dark CSS, and the adaptive stylesheet for embedded examples.
2. Preserve existing package override names. The SDKs work without installing this private package, so update their standalone fallbacks and fixed presets too. [The cross-package tests](src/lib/sdk-theme.spec.ts) compare them with the generated values.
3. Run `npx nx test design-tokens` and `npx nx test example-layouts`. Check the changed control in both themes. Test a fixed dark component on a light page as well as a component that follows the page.

For a visual comparison of the same Answer UI controls in Angular and React, follow the [browser checks](../answer-ui/DEVELOPMENT.md#evaluate-natural-questions).
