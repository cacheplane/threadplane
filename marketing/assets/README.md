# @threadplane-internal/marketing-assets

Branded social-card rendering for the marketing pipeline. `renderCard()` turns typed input into a PNG via satori (JSX→SVG) + @resvg/resvg-js (SVG→PNG). No Next.js dependency — runs anywhere Node does.

## Usage

```ts
import { renderCard } from '@threadplane-internal/marketing-assets';

const card = await renderCard({
  template: 'x-card',
  title: 'Build a streaming chat UI in Angular with LangGraph',
  subtitle: 'Signal-native streaming, wired to a LangGraph backend.',
});
// card.png is a Buffer; card.width / card.height / card.contentType describe it.
```

The X channel adapter embeds `card.png` directly in `Draft.media`.

## Templates

| id | size | use |
|----|------|-----|
| `x-card` | 1200×675 | X in-stream image (16:9) |
| `og-card` | 1200×630 | standard OpenGraph / Dev.to cover |

Both share `CardShell`, which is styled in the vocabulary of the website's card kit
(`apps/website/src/app/card/` — `tokens.ts` for the palette, `chrome.tsx` for the
chrome), so a card and the page it opens read as one product: a 92×3 ink rail over a
mono eyebrow, an Archivo Black headline, an optional subtitle, and a footer with the
trust pills (or an author byline) opposite the plane + "Threadplane" wordmark.

## Input

- `title` (required) — headline
- `subtitle` — supporting line
- `eyebrow` — kicker under the rail, uppercased in mono; defaults to "OPEN SOURCE · ANGULAR"
- `author` — `{ name, role?, photo? }`; when set, replaces the trust pills. `photo: 'brian-love'` adds Brian's round photo before the name

## Assets

- Fonts: bundled static TTFs in `fonts/` — Archivo Black (display, single weight),
  Archivo 400/600 (body), JetBrains Mono 700 (eyebrow + pills). No runtime fetch.
  Byte-identical to `apps/website/src/app/card/fonts/`, which `src/fonts.spec.ts`
  asserts: those are instanced to one weight and stripped of the variable tables
  satori cannot parse, so matching them exactly inherits both properties.
- Logo: an inline `<svg>` (the `Plane` component in `src/templates/card-shell.tsx`,
  kept identical to `apps/website/public/brand/mark.svg`). Satori renders inline SVG,
  so there is no bundled PNG any more and no `brand/` directory.
- Photos: `authors/brian-love.jpg`, a 512px square JPEG byte-identical to
  `apps/website/public/authors/brian-love.jpg` (asserted in `src/render.spec.ts`).
  Read by `src/photos.ts` and embedded as a data URI.
- `fonts/` and `authors/` are the directories copied into `dist/` by the Nx build assets array.

### Card colours

The standalone renderer keeps literal colours in `src/brand.ts`. The palette check in
`src/brand.spec.ts` compares every colour to the shared tokens used by the website
card kit. When adding a colour, include its corresponding design token in the check.
The same spec compares the inline plane path to `apps/website/public/brand/mark.svg`.

## Adding a template

1. Add a TSX wrapper in `src/templates/` calling `CardShell` with size params.
2. Register it in `src/templates/registry.ts` with width/height.
3. Add its id to `TemplateId` in `src/types.ts`.
4. Add a sample to `scripts/preview.ts`.

## Preview

```bash
npx tsx --tsconfig marketing/assets/tsconfig.lib.json marketing/assets/scripts/preview.ts
```

The `--tsconfig` flag points tsx at the JSX runtime config for the `.tsx` templates (the workspace-root tsconfig has no `jsx` setting). Writes sample PNGs to `marketing/assets/preview/` (gitignored). Open them to eyeball layout/fonts/mark.

## See also

- Spec: `docs/superpowers/specs/marketing/2026-05-17-brand-assets-design.md`
- Meta: `docs/superpowers/specs/marketing/2026-05-17-marketing-meta-design.md`
