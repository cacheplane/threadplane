import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { declarationsFor, loadStylesheet } from './style-contract';

/**
 * The registry of CSS declarations that are load-bearing and whose loss is
 * silent — the page still renders, just wrongly.
 *
 * Add an entry when you find yourself writing a comment in a stylesheet that
 * explains why a declaration must not be removed. That comment is the tell:
 * the next person cannot see the consequence from the code, and neither can
 * jsdom.
 *
 * Do not add ordinary styling here. A contract that fires on every design
 * tweak teaches people to delete contracts.
 */
interface StyleContract {
  file: string;
  selector: string;
  /** Why losing this is invisible. Read by whoever the failure wakes up. */
  why: string;
  requires: Record<string, RegExp>;
}

const CONTRACTS: StyleContract[] = [
  {
    file: 'docs.css',
    selector: '.docs-sidebar-lib-item-text',
    why: 'Title and tagline are sibling spans; this column is the only thing stacking them. Losing it renders every picker row as one run-on line — shipped to production in #892.',
    requires: {
      display: /display:\s*flex/,
      'flex-direction': /flex-direction:\s*column/,
    },
  },
  {
    file: 'docs.css',
    selector: '.docs-sidebar-lib-menu',
    why: 'The picker menu opens ~340px down a scrolling pane. Without a cap it runs past the fold and the last libraries are unreachable.',
    requires: {
      'max-height': /max-height:/,
      'overflow-y': /overflow-y:\s*auto/,
    },
  },
  {
    file: '../../../../libs/workspace-react/src/styles/workspace.css',
    selector: '.workspace-control-plane',
    why: 'The live navigation fills the bounded workspace grid instead of following the article height. Its full-height grid keeps the rail and independently scrolling pane inside the viewport.',
    requires: {
      display: /display:\s*grid/,
      height: /height:\s*100%/,
      'min-width': /min-width:\s*0/,
    },
  },
  {
    file: 'docs.css',
    selector: '.docs-prose a:not([data-mdx-chrome])',
    why: 'Tailwind Typography is inert in this app — `.prose` emits zero rules, so `--tw-prose-links` on MdxRenderer set a variable nothing read and every docs link rendered as plain body text (measured: rgb(28,28,28), no decoration). This rule is the only thing making a docs link look like a link.',
    requires: {
      color: /color:\s*var\(--color-accent\)/,
      'text-decoration': /text-decoration:\s*underline/,
    },
  },
  {
    file: 'docs.css',
    selector: '[data-mdx="callout"] .mdx-callout-body a:not([data-mdx-chrome])',
    why: "A callout's body text is already muted, so an accent-blue link inside a warning callout reads as a rendering error. Losing this leaves callout links legible but wrongly toned — the failure nobody reports.",
    requires: {
      color: /color:\s*var\(--callout-tone-text\)/,
      'font-weight': /font-weight:\s*500/,
    },
  },
  {
    file: 'docs.css',
    selector: '.docs-prose a[href^="http"]:not([data-mdx-chrome])::after',
    why: 'The only signal that a docs link leaves the site. Losing it renders an off-site link identically to an in-site one, which is invisible until someone loses their place.',
    requires: {
      content: /content:/,
    },
  },
  {
    file: '../app/global.css',
    selector: 'pre.shiki',
    why: "Shiki writes the theme background inline on the <pre> but emits no padding, so losing this sits the code flush against the dark surface's edges — on the homepage Code tabs, /langgraph, /render, /chat and every /solutions page. Deleted once already in #863, on a docs-only survey that concluded `.shiki` matched nothing.",
    requires: {
      padding: /padding:/,
    },
  },
  {
    file: '../../../../libs/workspace-react/src/styles/workspace.css',
    selector: '.workspace-control-plane [data-control-plane-pane]',
    why: 'The pane holds the whole docs nav in a fixed-height column. Without its own scrolling the lower sections are unreachable on short viewports.',
    requires: {
      'overflow-y': /overflow-y:\s*auto/,
    },
  },
  {
    file: 'docs.css',
    selector: '.website-workspace-host',
    why: 'The fixed site nav remains outside the workspace. This wrapper owns the remaining viewport and prevents the page footer from creating a second scroller.',
    requires: {
      height: /height:\s*100%/,
      'padding-top': /padding-top:\s*var\(--nav-h\)/,
      overflow: /overflow:\s*hidden/,
    },
  },
  {
    file: 'docs.css',
    selector: 'body:has([data-website-workspace-host]) [data-site-navigation]',
    why: 'Safari pans fixed chrome in layout-viewport coordinates; the site nav must stay aligned with the resized iframe host.',
    requires: {
      top: /top:\s*var\(--workspace-viewport-offset-top,\s*0px\)/,
    },
  },
  {
    file: 'docs.css',
    selector: '.website-workspace-host .workspace-shell',
    why: 'The shell fills the remaining height below the fixed site nav and frontend selector, without clipping its panels.',
    requires: {
      height: /height:\s*auto/,
      position: /position:\s*static/,
      top: /top:\s*auto/,
      flex: /flex:\s*1/,
      'min-height': /min-height:\s*0/,
    },
  },
  {
    file: 'docs.css',
    selector: '#site-content:has([data-website-workspace-host])',
    why: 'Workspace routes own the viewport beneath the global nav and must not inherit ordinary page/footer scrolling.',
    requires: {
      height: /height:\s*var\(--workspace-viewport-height,\s*100dvh\)/,
      top: /top:\s*var\(--workspace-viewport-page-top,\s*0px\)/,
      overflow: /overflow:\s*hidden/,
    },
  },
  {
    file: 'docs.css',
    selector: '#site-content:has([data-website-workspace-host]) > .footer-root',
    why: 'The workspace is a full-height surface; the ordinary marketing footer must not add document height behind it.',
    requires: {
      display: /display:\s*none/,
    },
  },
  {
    file: 'docs.css',
    selector: 'html:has([data-website-workspace-host])',
    why: 'Workspace routes must lock the document scroll root so oversized control-plane descendants cannot create a second vertical scroller outside the article panel.',
    requires: {
      height: /height:\s*100%/,
      overflow: /overflow:\s*hidden/,
      'overscroll-behavior': /overscroll-behavior:\s*none/,
    },
  },
  {
    file: 'docs.css',
    selector: 'body:has([data-website-workspace-host])',
    why: 'The body must join the route-scoped root lock; locking only the shell still lets descendant min-content inflate document scrolling.',
    requires: {
      height: /height:\s*100%/,
      overflow: /overflow:\s*hidden/,
      'overscroll-behavior': /overscroll-behavior:\s*none/,
    },
  },
  {
    file: 'docs.css',
    selector: '.tp-diagram-figure',
    why: 'Diagram SVGs are wider than the article column on narrow viewports. Without horizontal scrolling the figure either overflows the page or gets silently clipped.',
    requires: {
      'overflow-x': /overflow-x:\s*auto/,
    },
  },
  {
    file: 'docs.css',
    selector: '.tp-diagram-svg',
    why: 'The docs-scale cap keeps diagrams from ballooning past a readable width in the article column; losing it lets the SVG stretch to the full (scrollable) figure width instead. The 600px floor keeps SVG text at >=94% of designed size on phones (shrinking the box shrinks the type with it) while still fitting the ~632px desktop column scroll-free.',
    requires: {
      'max-width': /max-width:\s*680px/,
      'min-width': /min-width:\s*600px/,
    },
  },
  {
    file: 'docs.css',
    selector: '.tp-diagram-figure[data-scale="compact"] .tp-diagram-svg',
    why: 'Compact card diagrams must never inherit the 600px phone floor: inside a grid card that floor would force an internal scroll where none is affordable. Losing the min-width override silently reintroduces that 600px floor. Losing the max-width cap lets a wide grid card scale the diagram past its tuned compact type ramp, ballooning the text.',
    requires: {
      'min-width': /min-width:\s*0/,
      'max-width': /max-width:\s*420px/,
    },
  },
  {
    file: 'forms.css',
    selector: '[data-ui="form-control"]',
    why: 'Every form control shares one height and one focus ring. If either goes, inputs silently drift back to five sizes and lose keyboard visibility.',
    requires: {
      height: /height:\s*var\(--form-control-height\)/,
    },
  },
  {
    file: 'forms.css',
    selector: '[data-ui="form-control"]:focus-visible',
    why: 'WCAG 2.2 focus appearance. Without this ring keyboard users cannot see which field is active.',
    requires: {
      'box-shadow': /box-shadow:\s*var\(--form-focus-ring\)/,
    },
  },
  {
    file: 'forms.css',
    selector: '[data-ui="form-control"][aria-invalid="true"]',
    why: 'Errors are text plus a ring. Losing the ring leaves the icon-and-text line as the only cue, which reads as help text at a glance.',
    requires: {
      'box-shadow': /box-shadow:\s*var\(--form-error-ring\)/,
    },
  },
  {
    file: 'forms.css',
    selector: '[data-ui="form-row"]',
    why: 'The footer newsletter row once put its disclosure inside the flex row and the input collapsed to 26px. The row must only ever hold controls.',
    requires: {
      display: /display:\s*flex/,
      gap: /gap:/,
    },
  },
  {
    file: 'landing.css',
    selector: '.shiki[data-ui="highlighted-code"] > pre.shiki',
    why: 'A code pane that clips is silent: macOS overlay scrollbars draw nothing until a scroll starts (measured — `scrollbar-width` and `::-webkit-scrollbar` both leave 0px of layout gutter there), so the runtime-parity pane shipped ending mid-string at `assistantId: \'agent` (scrollWidth 609 / clientWidth 550 at 1440px) and looked complete. Wrapping is the fix, not the scrollbar: `pre-wrap` folds at existing whitespace and `break-word` catches the run that has none. Losing either leaves a pane that hides its payload with no affordance.',
    requires: {
      'white-space': /white-space:\s*pre-wrap/,
      'overflow-wrap': /overflow-wrap:\s*break-word/,
      'overflow-x': /overflow-x:\s*auto/,
    },
  },
  {
    file: 'landing.css',
    selector: '.install-dialog-command',
    why: 'The install command is the primary CTA\'s entire payload — 774px of shell in a 470px pane, so the reader saw `npm install @threadplane/angular @threadplane/langgraph @langcha…`. It is one line with no meaningful breaks, so it must wrap rather than scroll. Losing this silently truncates the one string the page exists to hand over.',
    requires: {
      'white-space': /white-space:\s*pre-wrap/,
      'overflow-wrap': /overflow-wrap:\s*anywhere/,
    },
  },
  {
    file: 'ui.css',
    selector: '[data-ui="button"]:focus-visible',
    why: "Without this the UA default `outline: auto 1px rgb(0, 95, 204)` draws a blue hairline straight on the primary button's own fill — invisible. Closing the install dialog returns focus to that button, so the keyboard user is left with no idea where they are. The ring uses --color-accent, which every section scope re-points, so it survives on all three grounds: scope navy (#15253E) against the signal-yellow fill on white, aviation yellow inside the dark band, and ink inside the signal scope, where the primary button inverts to an ink fill.",
    requires: {
      outline: /outline:\s*2px\s+solid\s+var\(--color-accent\)/,
      'outline-offset': /outline-offset:\s*2px/,
    },
  },
  {
    file: 'landing.css',
    selector: '.hero-demo-play',
    why: 'The play control renders on the reduced-motion path, at any width — autoplay is no longer width-gated — and sits on a near-black poster. It previously had `background: #111` and a black shadow, which read as bare white text with no button chrome. The light fill and dark ring are what make it look clickable. The fill is also fully opaque: at 97% the phone poster\'s own "Take control ↗" text read straight through it.',
    requires: {
      background: /background:\s*rgb\(248 248 248\)/,
      border: /border:\s*1px solid/,
      'min-height': /min-height:\s*44px/,
    },
  },
  {
    file: 'landing.css',
    selector: '.hero-demo-stage picture',
    why: 'The hero poster — the page\'s LCP element — is `height: 100%` of the stage. Wrapping it in a <picture> for the phone-width source put an inline box with no height of its own in between, so without an explicit block height here the percentage resolves against `auto` and the poster collapses to nothing.',
    requires: {
      display: /display:\s*block/,
      height: /height:\s*100%/,
    },
  },
  {
    file: 'landing.css',
    selector: '.marker-highlight',
    why: 'The hero subhead is centered and the highlighted boundary claim wraps at every width below ~1200px (it wraps mid-phrase at 390px). Without box-decoration-break: clone the browser paints ONE background box spanning the union of the wrapped lines, so the marker bleeds across the full paragraph width and past the text it is meant to emphasise — it still renders, just wrongly. The negative margins cancel the padding so the highlight does not shift the line box.',
    requires: {
      'box-decoration-break': /[^-]box-decoration-break:\s*clone/,
      '-webkit-box-decoration-break': /-webkit-box-decoration-break:\s*clone/,
    },
  },
];

function baseDeclarationsFor(css: string, selector: string): string {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  let ruleStart = 0;

  for (let index = 0; index < withoutComments.length; index += 1) {
    const character = withoutComments[index];
    if (character === '{') {
      if (depth === 0) {
        const ruleSelector = withoutComments.slice(ruleStart, index).trim();
        const close = withoutComments.indexOf('}', index + 1);
        if (ruleSelector === selector && close !== -1) {
          return withoutComments.slice(index + 1, close);
        }
      }
      depth += 1;
    } else if (character === '}') {
      depth -= 1;
      if (depth === 0) ruleStart = index + 1;
    }
  }

  return '';
}

// Two rules with the same `@media` query are legitimate CSS — the second
// docs.css author to add a `(pointer: coarse)` block should not have to know
// about the first one. Returning only the first match here would silently
// hand a contract the wrong block's contents instead of erroring, exactly
// the failure mode declarationsFor() already avoids by merging every rule
// that matches a selector. So this merges every block for the query too.
//
// Matching is on the *complete* query text (the text between `@media` and
// the opening `{`, trimmed) rather than a substring, so a compound query
// like `(pointer: coarse) and (min-width: 600px)` is a different query and
// never gets folded into a plainer `(pointer: coarse)` lookup.
function mediaBlock(css: string, query: string): string {
  const blocks: string[] = [];
  let searchFrom = 0;

  for (;;) {
    const start = css.indexOf('@media', searchFrom);
    if (start === -1) break;
    const open = css.indexOf('{', start);
    if (open === -1) break;

    const actualQuery = css.slice(start + '@media'.length, open).trim();
    let depth = 0;
    let end = -1;

    for (let index = open; index < css.length; index += 1) {
      if (css[index] === '{') depth += 1;
      if (css[index] === '}') {
        depth -= 1;
        if (depth === 0) {
          end = index;
          break;
        }
      }
    }

    if (end === -1) break;
    if (actualQuery === query) {
      blocks.push(css.slice(open + 1, end));
    }
    searchFrom = end + 1;
  }

  return blocks.join('\n');
}

describe('style contracts', () => {
  it('places the contact form and editorial copy side by side on desktop', () => {
    const grid = 'contact-editorial-grid';
    const page = readFileSync(resolve(__dirname, '../app/contact/page.tsx'), 'utf8');
    expect(page).toContain(`className="${grid}"`);
    // The mobile rule also declares columns, but collapses the grid to one track.
    const desktop = baseDeclarationsFor(loadStylesheet('services.css'), `.${grid}`);
    expect(desktop).toMatch(/display:\s*grid/);
    expect(desktop).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1fr\)/);
  });

  it('does not restore the retired docs rail beside the workspace navigation', () => {
    for (const file of ['docs.css', 'docs-reading.css', 'pages.css']) {
      expect(loadStylesheet(file), file).not.toMatch(/\.docs-control-plane(?![\w-])/);
    }
  });

  for (const contract of CONTRACTS) {
    describe(`${contract.file} ${contract.selector}`, () => {
      const declarations = declarationsFor(loadStylesheet(contract.file), contract.selector);

      it('has a rule at all', () => {
        // A selector that stops matching is the loudest way this drifts: the
        // rule was renamed or deleted and every property assertion below would
        // otherwise fail with the same unhelpful message.
        expect(declarations, contract.why).not.toBe('');
      });

      for (const [property, pattern] of Object.entries(contract.requires)) {
        it(`declares ${property}`, () => {
          expect(declarations, contract.why).toMatch(pattern);
        });
      }
    });
  }

  describe('API reference code blocks', () => {
    const css = loadStylesheet('api-reference.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const hover = css.match(/@media \(hover: hover\) \{([\s\S]*?)\n\}/)?.[1] ?? '';

    it('hides Copy only where a pointer can hover', () => {
      expect(hover).toMatch(/\.api-reference-detail \.mdx-pre-copy \{[^}]*opacity:\s*0/);
      // Outside that block nothing hides it: a touch device always shows it.
      expect(css.replace(hover, '')).not.toMatch(/\.mdx-pre-copy[^{]*\{[^}]*opacity:\s*0/);
    });

    it('reveals Copy on block hover, keyboard focus in the block and while it reads Copied', () => {
      const reveal = hover.match(/([^{}]+)\{\s*opacity:\s*1;?\s*\}/)?.[1] ?? '';
      expect(reveal).toContain('.mdx-pre-wrap:is(:hover, :focus-within) > .mdx-pre-copy');
      expect(reveal).toContain('.mdx-pre-copy:is(:focus-visible, [data-copied])');
      // Hidden by opacity, so the button keeps its place in the tab order.
      expect(hover).not.toMatch(/display:\s*none|visibility:\s*hidden/);
    });

    it('keeps the touch layout out of the API sheet, which docs-reading owns', () => {
      expect(mediaBlock(css, '(hover: none)')).toBe('');
    });

    it('puts Copy inside the code block, beside the code, where a pointer cannot hover', () => {
      const reading = loadStylesheet('docs-reading.css').replace(/\/\*[\s\S]*?\*\//g, '');
      const touch = mediaBlock(reading, '(hover: none)');
      expect(touch).not.toBe('');
      const wrap = baseDeclarationsFor(touch, '.docs-workspace-article .mdx-pre-wrap');
      expect(wrap).toMatch(/display:\s*flex/);
      expect(wrap).toMatch(/background:\s*var\(--docs-code-bg\)/);
      expect(wrap).toMatch(/border:\s*1px solid var\(--docs-code-border\)/);
      const copy = baseDeclarationsFor(touch, '.docs-workspace-article .mdx-pre-wrap > .mdx-pre-copy');
      expect(copy).toMatch(/position:\s*static/);
      expect(copy).toMatch(/flex:\s*none/);
      expect(copy).toMatch(/align-self:\s*flex-start/);
      expect(copy).toMatch(/margin:\s*var\(--space-1\)/);
      const pre = baseDeclarationsFor(touch, '.docs-workspace-article .mdx-pre-wrap > pre.mdx-pre');
      expect(pre).toMatch(/flex:\s*1(?![\d.])/);
      expect(pre).toMatch(/min-width:\s*0/);
      expect(pre).toMatch(/padding-inline:\s*var\(--space-4\) var\(--space-2\)/);
      expect(pre).toMatch(/border:\s*0/);
      expect(pre).toMatch(/border-radius:\s*0/);
      // Declared after the 64px pre padding it must beat, at equal specificity.
      expect(reading.indexOf('@media (hover: none)')).toBeGreaterThan(reading.indexOf('padding-right: 64px'));
    });

    it('pushes kind and version to the end of the package line', () => {
      const end = baseDeclarationsFor(css, '.api-reference-meta-end');
      expect(end).toMatch(/margin-left:\s*auto/);
      expect(end).toMatch(/display:\s*flex/);
      expect(end).toMatch(/gap:\s*var\(--space-2\)/);
    });

    it('swaps the short declaration for the full one without script', () => {
      expect(css).toMatch(
        /\.api-reference-declaration-short:has\(\+ details\[open\]\) \{\s*display:\s*none/,
      );
    });
  });

  describe('API reference spacing scale', () => {
    const css = loadStylesheet('api-reference.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const leftMenu = /api-navigation|api-scope-picker|api-reference-navigation/;
    // A rule is exempt only when every selector in its list belongs to the left menu
    // (commas inside :is(...) do not separate selectors).
    const outOfScope = { test: (selector: string) => selector.split(/,(?![^(]*\))/).every((part) => leftMenu.test(part)) };
    const allowed = /^(?:0|auto|var\(--(?:space-(?:1|2|4|6|8|12)|site-gutter|docs-page-top)\)|80px)$/;

    // Every `property: value` pair with its rule selector, nested @media included.
    function spacingDeclarations(): { selector: string; property: string; value: string }[] {
      const found: { selector: string; property: string; value: string }[] = [];
      let depth = 0;
      let start = 0;
      let selector = '';
      for (let index = 0; index < css.length; index += 1) {
        const character = css[index];
        if (character === '{') {
          const prelude = css.slice(start, index).trim();
          if (!prelude.startsWith('@')) selector = prelude;
          depth += 1;
          start = index + 1;
        } else if (character === '}') {
          const body = css.slice(start, index);
          if (selector && body.trim()) {
            for (const part of body.split(';')) {
              const match = part.match(/^\s*((?:margin|padding)[\w-]*|gap|column-gap|row-gap)\s*:\s*([^]+?)\s*$/);
              if (match) found.push({ selector, property: match[1], value: match[2] });
            }
          }
          depth -= 1;
          selector = '';
          start = index + 1;
        }
      }
      return found;
    }

    it('uses only scale tokens, the page gutter and the page bottom in content rules', () => {
      const declarations = spacingDeclarations();
      const inScope = declarations.filter(({ selector }) => !outOfScope.test(selector));
      // Guards against the parser silently matching nothing.
      expect(inScope.length).toBeGreaterThan(50);
      expect(declarations).toContainEqual(
        expect.objectContaining({ selector: '.api-reference-page', property: 'padding' }),
      );
      const offenders = inScope
        .filter(({ value }) =>
          value.split(/\s+(?![^(]*\))/).some((length) => !allowed.test(length)),
        )
        .map(({ selector, property, value }) => `${selector} { ${property}: ${value} }`);
      expect(offenders).toEqual([]);
    });

    it('sets the page padding from the shared page-top token', () => {
      expect(baseDeclarationsFor(css, '.api-reference-page')).toMatch(
        /padding:\s*var\(--docs-page-top\) var\(--site-gutter\) 80px/,
      );
    });
  });

  describe('docs menu button in the site header on phones', () => {
    const chrome = loadStylesheet('chrome.css');
    const docs = loadStylesheet('docs.css');

    // The workspace host mounts after hydration; Nav renders data-route in the
    // server HTML, so the first paint already has the 48px docs header.
    const DOCS_NAV = "nav[data-site-navigation][data-route='docs']";
    // A /docs URL can render the not-found or error page, which has no docs
    // menu: those keep the 64px header and the site menu.
    const DOCS_PAGE = `:has(${DOCS_NAV}):not(:has(.recovery-page))`;

    it('makes the header 48px on docs routes, keyed on the server-rendered nav attribute', () => {
      const phone = mediaBlock(chrome, '(max-width: 47.999rem)');
      expect(declarationsFor(phone, `:root${DOCS_PAGE}`)).toMatch(
        /--nav-h:\s*48px/,
      );
      expect(phone).not.toMatch(/data-website-workspace-host/);
      expect(baseDeclarationsFor(chrome, ':root')).toMatch(/--nav-h:\s*64px/);
    });

    it('hides the site hamburger on phone docs pages keyed on the nav attribute, but not on recovery pages', () => {
      const phone = mediaBlock(docs, '(max-width: 47.999rem)');
      expect(declarationsFor(phone, `body${DOCS_PAGE} .nav-hamburger`)).toMatch(/display:\s*none/);
      expect(declarationsFor(phone, `body${DOCS_PAGE} .nav-mobile-overlay`)).toMatch(/display:\s*none/);
      expect(declarationsFor(phone, `body:has(${DOCS_NAV}) .nav-hamburger`)).toBe('');
    });

    it('hides the site hamburger from 768px to 1023px only where the workspace renders, as before the phone shell', () => {
      const tablet = mediaBlock(docs, '(max-width: 63.999rem)');
      expect(declarationsFor(tablet, 'body:has([data-website-workspace-host]) .nav-hamburger')).toMatch(/display:\s*none/);
      expect(declarationsFor(tablet, 'body:has([data-website-workspace-host]) .nav-mobile-overlay')).toMatch(/display:\s*none/);
      expect(tablet).not.toMatch(/data-route/);
    });

    it('keeps the server-rendered article below the header at every width until the workspace mounts', () => {
      expect(baseDeclarationsFor(docs, '.website-workspace-fallback[data-docs-reading]')).toMatch(/padding-top:\s*var\(--nav-h\)/);
      expect(declarationsFor(mediaBlock(docs, '(scripting: enabled)'), '.website-workspace-fallback[data-docs-reading]::before')).toMatch(/height:\s*40px/);
    });

    it('drops the empty browse slot so the breadcrumb starts on the 16px gutter', () => {
      const phone = mediaBlock(docs, '(max-width: 47.999rem)');
      expect(declarationsFor(phone, `body${DOCS_PAGE} [data-workspace-browse]`)).toMatch(/display:\s*none/);
    });

    it('styles the portalled trigger as a 44px icon-only target on the gutter', () => {
      const phone = mediaBlock(docs, '(max-width: 47.999rem)');
      const trigger = declarationsFor(
        phone,
        '[data-workspace-navigation-slot] .workspace-mobile-navigation-trigger',
      );
      expect(trigger).toMatch(/margin-right:\s*-10px/);
      expect(
        declarationsFor(
          phone,
          '[data-workspace-navigation-slot] .workspace-mobile-navigation-trigger svg',
        ),
      ).toMatch(/width:\s*24px/);
      expect(
        declarationsFor(phone, '[data-workspace-navigation-slot] [data-workspace-navigation-label]'),
      ).toMatch(/clip-path:\s*inset\(50%\)/);
    });
  });

  describe('mobile sub-bar and bottom tab bar', () => {
    const shared = loadStylesheet('../../../../libs/workspace-react/src/styles/workspace.css');
    const brand = loadStylesheet('workspace-brand.css');
    const phone = mediaBlock(shared, '(max-width: 47.999rem)');
    const toolbar = '[data-workspace-toolbar]';
    const context = '[data-workspace-toolbar-context]';
    const modes = '[data-workspace-toolbar-modes]';
    const mode = '[data-workspace-toolbar-mode]';

    it('finds the phone block', () => {
      expect(phone).toContain(toolbar);
    });

    it('declares the tab bar height on the shell', () => {
      expect(baseDeclarationsFor(shared, '.workspace-shell')).toMatch(/--workspace-tabbar-height:\s*56px/);
    });

    it('turns the toolbar into a sticky 40px sub-bar', () => {
      const rules = declarationsFor(phone, toolbar);
      expect(rules).toMatch(/position:\s*sticky/);
      expect(rules).toMatch(/top:\s*0(?![\w.])/);
      expect(rules).toMatch(/min-height:\s*40px/);
      // A fixed height: the 44px buttons inside must not stretch the bar.
      expect(rules).toMatch(/(?<![\w-])height:\s*40px/);
      expect(rules).toMatch(/padding:\s*0 16px/);
      expect(rules).toMatch(/flex-wrap:\s*nowrap/);
    });

    it('shows a truncating breadcrumb on the left', () => {
      const rules = declarationsFor(phone, context);
      expect(rules).toMatch(/display:\s*block/);
      expect(rules).toMatch(/margin-left:\s*0/);
      expect(rules).toMatch(/min-width:\s*0/);
      expect(rules).toMatch(/flex:\s*1(?![\w.])/);
      expect(declarationsFor(phone, `${context} li:nth-last-child(n + 3)`)).toMatch(/display:\s*none/);
      const last = declarationsFor(phone, `${context} li:last-child`);
      expect(last).toMatch(/overflow:\s*hidden/);
      expect(last).toMatch(/text-overflow:\s*ellipsis/);
      expect(last).toMatch(/white-space:\s*nowrap/);
    });

    it('pins the mode nav to the bottom edge as a four-column tab bar', () => {
      const rules = declarationsFor(phone, modes);
      expect(rules).toMatch(/position:\s*fixed/);
      expect(rules).toMatch(/inset:\s*auto 0 0 0/);
      expect(rules).toMatch(/z-index:\s*40/);
      expect(rules).toMatch(/display:\s*grid/);
      expect(rules).toMatch(/grid-template-columns:\s*repeat\(4, 1fr\)/);
      expect(rules).toMatch(/height:\s*calc\(var\(--workspace-tabbar-height\) \+ env\(safe-area-inset-bottom\)\)/);
      expect(rules).toMatch(/padding:\s*0 0 env\(safe-area-inset-bottom\)/);
      expect(rules).toMatch(/border-radius:\s*0/);
      expect(rules).toMatch(/border-top:\s*1px solid var\(--ds-border\)/);
      expect(rules).toMatch(/background:\s*var\(--ds-surface, #fff\)/);
    });

    it('stacks each tab icon over its label', () => {
      const rules = declarationsFor(phone, mode);
      expect(rules).toMatch(/flex-direction:\s*column/);
      expect(rules).toMatch(/gap:\s*2px/);
      expect(rules).toMatch(/min-height:\s*56px/);
      expect(rules).toMatch(/font-size:\s*11px/);
      expect(rules).toMatch(/border-radius:\s*0/);
      const pressed = declarationsFor(phone, `${mode}[aria-pressed='true']`);
      expect(pressed).toMatch(/box-shadow:\s*none/);
      const icon = declarationsFor(phone, `${mode}[aria-pressed='true'] svg`);
      expect(icon).toMatch(/background:\s*var\(--site-highlight, /);
      expect(icon).toMatch(/border-radius:\s*8px/);
      expect(icon).toMatch(/padding:\s*2px 12px/);
      expect(icon).toMatch(/box-sizing:\s*content-box/);
    });

    it('keeps the last line of the article above the tab bar, only under the toolbar layout', () => {
      expect(
        declarationsFor(phone, "[data-workspace-navigation-layout='toolbar'] [data-workspace-panels]"),
      ).toMatch(/padding-bottom:\s*calc\(var\(--workspace-tabbar-height\) \+ env\(safe-area-inset-bottom\)\)/);
      // The rail layout (cockpit) renders no tab bar, so it must reserve nothing.
      expect(declarationsFor(phone, '[data-workspace-panels]')).toBe('');
      expect(declarationsFor(shared, '[data-workspace-panels]')).not.toMatch(/padding-bottom/);
    });

    it('keeps the pressed tab distinguishable without the pill', () => {
      const pill = declarationsFor(phone, `${mode}[aria-pressed='true'] svg`);
      expect(pill).toMatch(/background:\s*var\(--site-highlight, var\(--ds-accent-surface\)\)/);
      const pressed = declarationsFor(phone, `${mode}[aria-pressed='true']`);
      expect(pressed).toMatch(/color:\s*var\(--ds-text-primary\)/);
      expect(pressed).toMatch(/font-weight:\s*600/);
      const forced = mediaBlock(shared, '(forced-colors: active)');
      expect(declarationsFor(forced, `${mode}[aria-pressed='true']`)).toMatch(/outline:\s*2px solid Highlight/);
    });

    it('stacks the open tools menu above the tab bar on phones', () => {
      expect(declarationsFor(phone, "[data-workspace-toolbar-tools] [role='menu']")).toMatch(/z-index:\s*50/);
    });

    it('does not apply the tablet 72px toolbar height on phones', () => {
      expect(mediaBlock(brand, '(max-width: 1023px)')).not.toMatch(/data-workspace-surface\] > header/);
      const override = declarationsFor(
        mediaBlock(brand, '(max-width: 767px)'),
        '.website-workspace-host [data-workspace-surface] > header[data-workspace-toolbar]',
      );
      expect(override).toMatch(/min-height:\s*40px/);
      expect(override).toMatch(/(?<![\w-])height:\s*40px/);
      // The 1px bottom border counts inside the 40px.
      expect(override).toMatch(/box-sizing:\s*border-box/);
      expect(override).toMatch(/padding:\s*0 var\(--site-gutter\)/);
      expect(declarationsFor(phone, '[data-workspace-toolbar]')).toMatch(/box-sizing:\s*border-box/);
    });
  });

  describe('docs page top token', () => {
    it('is set on the root so pages keep their padding before the workspace host exists', () => {
      const css = loadStylesheet('workspace-brand.css');
      expect(baseDeclarationsFor(css, ':root')).toMatch(/--docs-page-top:\s*var\(--space-4\)/);
      expect(declarationsFor(mediaBlock(css, '(min-width: 768px)'), ':root')).toMatch(
        /--docs-page-top:\s*var\(--space-6\)/
      );
      expect(baseDeclarationsFor(css, '.website-workspace-host')).not.toMatch(/--docs-page-top/);
    });
  });

  describe('examples directory top', () => {
    it('starts at the same distance under the toolbar as guides and API pages', () => {
      expect(declarationsFor(loadStylesheet('docs-examples.css'), '.docs-examples')).toMatch(
        /padding:\s*var\(--docs-page-top\) var\(--site-gutter\) 64px/
      );
    });
  });

  describe('announcement toast on phone docs pages', () => {
    it('sits above the bottom tab bar instead of over its tabs', () => {
      const css = loadStylesheet('chrome.css').replace(/\/\*[\s\S]*?\*\//g, '');
      const phone = css.match(
        /@media \(max-width: 47\.999rem\)\s*\{\s*html:has\(nav\[data-site-navigation\]\[data-route='docs'\]\):not\(:has\(\.recovery-page\)\) \.toast-root\s*\{([^}]*)\}/
      );
      expect(phone?.[1]).toContain(
        'bottom: calc(56px + env(safe-area-inset-bottom) + var(--space-4))'
      );
      // The offset follows the library's tab bar height.
      expect(loadStylesheet('../../../../libs/workspace-react/src/styles/workspace.css')).toContain(
        '--workspace-tabbar-height: 56px'
      );
    });
  });

  describe('full-screen docs menu on phones', () => {
    // Selectors wrap across lines in the source; declarationsFor matches whole selectors.
    const shared = loadStylesheet('../../../../libs/workspace-react/src/styles/workspace.css').replace(/\n\s+(?=[.[])/g, ' ');
    const docs = loadStylesheet('docs.css').replace(/\n\s+(?=[.[])/g, ' ');
    const frame = ".workspace-mobile-control-plane[data-variant='mobile'][data-layout='pane']";
    const panel = `${frame} .workspace-mobile-control-plane-panel`;
    const header = `${frame} .workspace-mobile-control-plane-header`;

    it('lets the panel fill the viewport', () => {
      expect(declarationsFor(shared, panel)).toMatch(/max-width:\s*none/);
      expect(declarationsFor(shared, frame)).toMatch(/inset:\s*0/);
    });

    it('covers the fixed site header and a sheet-open toolbar', () => {
      const z = Number(declarationsFor(shared, frame).match(/z-index:\s*(\d+)/)?.[1]);
      // The site header is the fixed Tailwind z-50 nav in Nav.tsx.
      const nav = readFileSync(resolve(__dirname, '../components/shared/Nav.tsx'), 'utf8');
      expect(nav).toMatch(/className="fixed top-0 left-0 right-0 z-50 nav-bar"/);
      expect(z).toBeGreaterThan(60);
    });

    it('sizes the header row and its title', () => {
      const rules = declarationsFor(shared, header);
      expect(rules).toMatch(/min-height:\s*48px/);
      expect(rules).toMatch(/padding:\s*0 16px/);
      expect(declarationsFor(shared, `${header} > span`)).toMatch(/font:\s*600 15px\/20px/);
      expect(declarationsFor(shared, `${header} button`)).toMatch(/margin-right:\s*-10px/);
      expect(declarationsFor(shared, `${header} button`)).toMatch(/width:\s*44px/);
    });

    it('keeps the header fixed, scrolls the content, and pads the safe areas', () => {
      const rules = declarationsFor(shared, panel);
      expect(rules).toMatch(/padding-top:\s*env\(safe-area-inset-top\)/);
      expect(rules).toMatch(/padding-bottom:\s*env\(safe-area-inset-bottom\)/);
      expect(rules).toMatch(/overflow:\s*hidden/);
      expect(declarationsFor(shared, `${frame} .workspace-control-plane[data-mobile]`)).toMatch(
        /overflow-y:\s*auto/,
      );
    });

    it('renders the control plane as a single column in the toolbar layout', () => {
      expect(
        declarationsFor(shared, `${frame} .workspace-control-plane[data-mobile]`),
      ).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/);
    });

    it('slides up over 250ms and drops the motion under reduced motion', () => {
      expect(declarationsFor(shared, `${frame}[data-state='open'] .workspace-mobile-control-plane-panel`)).toMatch(
        /animation:\s*workspace-menu-in 250ms/,
      );
      expect(shared).toMatch(
        /@keyframes workspace-menu-in\s*{\s*from\s*{\s*transform:\s*translateY\(100%\)[^}]*}\s*to\s*{\s*transform:\s*translateY\(0\)/,
      );
      const reduced = mediaBlock(shared, '(prefers-reduced-motion: reduce)');
      expect(declarationsFor(reduced, `${frame}[data-state='open'] .workspace-mobile-control-plane-panel`)).toMatch(
        /animation:\s*none/,
      );
      expect(declarationsFor(reduced, panel)).toMatch(/transition:\s*none/);
    });

    it('leaves the library default (cockpit) drawer untouched', () => {
      expect(declarationsFor(shared, '.workspace-mobile-control-plane-panel')).toMatch(/max-width:\s*360px/);
      expect(declarationsFor(shared, ".workspace-mobile-control-plane[data-variant='mobile']")).not.toMatch(/z-index/);
    });

    it('hides the toolbar copy of the menu trigger on phones only', () => {
      const phone = mediaBlock(docs, '(max-width: 47.999rem)');
      expect(
        declarationsFor(
          phone,
          "body:has(nav[data-site-navigation][data-route='docs']):not(:has(.recovery-page)) [data-workspace-toolbar] .workspace-mobile-navigation-trigger",
        ),
      ).toMatch(/display:\s*none/);
      expect(docs).not.toMatch(/@media \(min-width: 48rem\)[^{]*{[^}]*\[data-workspace-toolbar\] \.workspace-mobile-navigation-trigger/);
    });
  });

  describe('outline rail and API tab top', () => {
    const css = loadStylesheet('workspace-brand.css');

    it('start level with the article', () => {
      expect(baseDeclarationsFor(css, '.docs-toc')).toMatch(/padding:\s*var\(--docs-page-top\) /);
      expect(baseDeclarationsFor(css, ".website-workspace-host [aria-label='API mode']")).toMatch(
        /padding:\s*var\(--docs-page-top\) /,
      );
    });
  });

  describe('page actions in the workspace header menu', () => {
    const css = loadStylesheet('docs.css');
    const menuCss = loadStylesheet('../../../../libs/workspace-react/src/styles/workspace.css');
    const menu = baseDeclarationsFor(menuCss, "[data-workspace-toolbar-tools] [role='menu']");

    it('leaves the article without a trigger, tooltip or popup of its own', () => {
      for (const stylesheet of ['docs.css', 'docs-reading.css', 'workspace-brand.css']) {
        expect(loadStylesheet(stylesheet), stylesheet).not.toMatch(
          /\.docs-page-actions-(?:trigger|tooltip|menu|item)\b|\.docs-page-header\b/,
        );
      }
      expect(loadStylesheet('api-reference.css')).not.toContain('.api-reference-actions');
    });

    it('keeps the menu inside a 375px viewport and scrolls it when it is tall', () => {
      expect(menu).toMatch(/max-width:\s*min\(320px,\s*calc\(100vw - 32px\)\)/);
      expect(menu).toMatch(/max-height:\s*min\(72vh,\s*600px\)/);
      expect(menu).toMatch(/overflow-y:\s*auto/);
      expect(menu).toMatch(/box-sizing:\s*border-box/);
    });

    it('scrolls a long heading list inside the menu', () => {
      const headings = baseDeclarationsFor(css, '.docs-page-actions-headings');
      expect(headings).toMatch(/max-height:\s*min\(40vh,\s*320px\)/);
      expect(headings).toMatch(/margin:\s*0 0 var\(--space-1\)/);
      expect(headings).toMatch(/overflow-y:\s*auto/);
    });

    describe('bottom sheet on phones', () => {
      const sheet = "[data-workspace-toolbar-tools] [role='menu'][data-presentation='sheet']";
      const item = `${sheet} [role='menuitem']`;

      it('pins the menu to the bottom edge, scrolling as a whole', () => {
        const rules = declarationsFor(menuCss, sheet);
        expect(rules).toMatch(/position:\s*fixed/);
        expect(rules).toMatch(/inset:\s*auto 0 0 0/);
        expect(rules).toMatch(/max-width:\s*none/);
        expect(rules).toMatch(/min-width:\s*0/);
        expect(rules).toMatch(/max-height:\s*80dvh/);
        expect(rules).toMatch(/border-radius:\s*16px 16px 0 0/);
        expect(rules).toMatch(/padding:\s*8px 0 calc\(8px \+ env\(safe-area-inset-bottom\)\)/);
        expect(rules).toMatch(/z-index:\s*60/);
        expect(rules).toMatch(/overflow-y:\s*auto/);
      });

      it('draws no grab handle, since the sheet has no swipe gesture, and keeps every row at a 44px target', () => {
        expect(declarationsFor(menuCss, `${sheet}::before`)).toBe('');
        const rows = declarationsFor(menuCss, item);
        expect(rows).toMatch(/min-height:\s*44px/);
        expect(rows).toMatch(/padding:\s*10px 16px/);
        expect(rows).toMatch(/border-radius:\s*0/);
      });

      it('styles the group labels and the scrim', () => {
        const label = declarationsFor(menuCss, '[data-workspace-toolbar-group-label]');
        expect(label).toMatch(/padding:\s*16px 16px 4px/);
        expect(label).toMatch(/text-transform:\s*uppercase/);
        expect(label).toMatch(/letter-spacing:\s*\.06em/);
        const scrim = declarationsFor(menuCss, '[data-workspace-toolbar-scrim]');
        expect(scrim).toMatch(/position:\s*fixed/);
        expect(scrim).toMatch(/inset:\s*0/);
        expect(scrim).toMatch(/z-index:\s*59/);
        expect(scrim).toMatch(/color-mix\(in srgb, var\(--ds-text-primary\) 35%, transparent\)/);
      });

      it('lifts the toolbar above the site header while the sheet is open', () => {
        expect(declarationsFor(menuCss, "[data-workspace-toolbar][data-workspace-toolbar-sheet-open]")).toMatch(
          /z-index:\s*60/,
        );
      });

      it('slides up, and holds still under reduced motion', () => {
        expect(declarationsFor(menuCss, sheet)).toMatch(/animation:\s*workspace-sheet-in 200ms/);
        expect(menuCss).toMatch(/@keyframes workspace-sheet-in/);
        const reduced = mediaBlock(menuCss, '(prefers-reduced-motion: reduce)');
        expect(declarationsFor(reduced, sheet)).toMatch(/animation:\s*none/);
      });

      it('lets the outline grow inside a sheet that scrolls as a whole', () => {
        const headings = declarationsFor(css, `${sheet} .docs-page-actions-headings`);
        expect(headings).toMatch(/max-height:\s*none/);
        expect(headings).toMatch(/margin:\s*0/);
        expect(declarationsFor(css, `${item}.docs-page-actions-heading`)).toMatch(/min-height:\s*44px/);
      });
    });

    it('leaves no separator behind a page-actions slot that renders nothing', () => {
      expect(
        declarationsFor(
          menuCss,
          '[data-workspace-toolbar-page-actions]:empty + [data-workspace-toolbar-separator]',
        ),
      ).toMatch(/display:\s*none/);
    });

    it('keeps heading links at a 44px target on coarse pointers', () => {
      expect(
        declarationsFor(
          mediaBlock(css, '(pointer: coarse)'),
          "[data-workspace-toolbar-tools] [role='menuitem'].docs-page-actions-heading",
        ),
      ).toMatch(/min-height:\s*44px/);
    });

    it('hides the shortcut hint on coarse pointers', () => {
      expect(
        declarationsFor(mediaBlock(css, '(pointer: coarse)'), '.docs-control-plane-search-kbd')
      ).toMatch(/display:\s*none/);
    });

    it('does not merge a compound query into a simpler one', () => {
      const compoundCss = `
        @media (pointer: coarse) { .a { color: red; } }
        @media (pointer: coarse) and (min-width: 600px) { .b { color: blue; } }
      `;
      expect(mediaBlock(compoundCss, '(pointer: coarse)')).toContain('.a');
      expect(mediaBlock(compoundCss, '(pointer: coarse)')).not.toContain('.b');
    });
  });

  describe('landing.css hero demo stage ratio', () => {
    const css = loadStylesheet('landing.css');
    const phone = mediaBlock(css, '(max-width: 767px)');

    /**
     * Match the 390x988 capture (shipped 585x1482) so cover crops nothing.
     * Keep the stage, recorder viewport, and HeroDemo.tsx dimensions synchronized.
     */
    it('holds the phone poster ratio below the breakpoint', () => {
      expect(declarationsFor(phone, '.hero-demo-stage')).toMatch(/aspect-ratio:\s*195\s*\/\s*494/);
    });

    it('keeps the desktop stage at the desktop capture ratio', () => {
      expect(baseDeclarationsFor(css, '.hero-demo-stage')).toMatch(/aspect-ratio:\s*1200\s*\/\s*720/);
    });

    /**
     * With the asset and the stage on the same ratio, cover crops nothing.
     * A re-introduced object-position would mean someone is cropping again.
     */
    it('does not nudge the poster away from its own frame', () => {
      expect(declarationsFor(phone, '.hero-demo-poster')).not.toMatch(/object-position:/);
      expect(baseDeclarationsFor(css, '.hero-demo-poster')).not.toMatch(/object-position:/);
    });

    /**
     * Guards the two assertions above against passing vacuously: landing.css
     * carries several `(max-width: 767px)` blocks, and mediaBlock() merges
     * them, so an empty merge would satisfy every `not.toMatch` here.
     */
    it('actually found the phone block', () => {
      expect(phone).toContain('.hero-demo-stage');
    });
  });

  /**
   * The compatibility band's accessibility rests entirely on one CSS idiom,
   * and nothing else in the repo can see it break. The plate is
   * `aria-hidden="true"`, so `.airport-stack` is the section's only accessible
   * content — and the five model-provider names and the "never talks to them"
   * claim exist nowhere else in the DOM. Switch the desktop rule to
   * `display: none` and every unit test and every e2e case stays green while a
   * screen reader hears an empty section. A review of this band already caught
   * exactly that once.
   */
});
