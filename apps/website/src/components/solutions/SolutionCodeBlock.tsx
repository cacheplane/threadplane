import { codeToHtml } from 'shiki';
import { codeColorReplacements } from '@threadplane/cockpit-shell';
import { Container } from '../ui/Container';
import { Section } from '../ui/Section';
import type {
  SolutionConfig,
  SolutionCode,
  SolutionCodeBlocks,
} from '../../lib/solutions-data';

/**
 * The `code` block on a solutions page.
 *
 * Highlighted with Shiki directly rather than through `rehype-pretty-code`:
 * that plugin only runs over MDX, and these pages are TSX. The theme matches
 * `MdxRenderer`'s (`tokyo-night`) so a snippet here reads the same as one in
 * the docs.
 *
 * This is an async Server Component, so highlighting happens at build time and
 * ships no Shiki payload to the browser.
 */
async function highlight(block: SolutionCode) {
  return codeToHtml(block.source, {
    lang: block.language,
    theme: 'tokyo-night',
    colorReplacements: codeColorReplacements,
  });
}

export async function SolutionCodeBlock({
  code,
  reactExample,
}: {
  code: SolutionCodeBlocks;
  reactExample: SolutionConfig['reactExample'];
}) {
  // Highlight every block up front: an async map inside JSX would give React
  // promises to render rather than markup.
  const rendered = await Promise.all(
    code.map(async (block) => ({ ...block, html: await highlight(block) }))
  );

  return (
    <Section surface="canvas" ariaLabelledBy="solution-code-heading">
      <Container>
        <div className="sol-code-wrap">
          <h2 id="solution-code-heading" className="sol-code-heading">
            Real code. Your starting point.
          </h2>
          <p className="solutions-code-intro">
            Inspect the Angular implementation below or try a related React source example.
          </p>
          <p className="solutions-code-intro">
            <a href={reactExample.href + '?mode=run'}>{reactExample.label} in React ↗</a>
            {' · '}
            <a href={reactExample.href + '?mode=code'}>View React code ↗</a>
          </p>
          <details className="solutions-code-disclosure">
            <summary>
              Explore the Angular implementation <span aria-hidden="true">+</span>
            </summary>
            {rendered.map((block, index) => (
              <div
                key={block.label}
                className="sol-code-block-item"
                data-first={index === 0 || undefined}
              >
                <p className="sol-code-block-label">{block.label}</p>
                {/*
            Shiki emits a <pre> carrying its own background; its padding and
            `overflow-x: auto` come from the `pre.shiki` / `pre` rules in
            global.css, so this wrapper owns only the frame.
            `overflow: hidden` is what makes the radius clip that background — it
            must not be `auto`, which would nest a second scroll container around
            a element that already scrolls and can show two scrollbars.
          */}
                <div
                  className="solution-code"
                  dangerouslySetInnerHTML={{ __html: block.html }}
                />
              </div>
            ))}
          </details>
        </div>
      </Container>
    </Section>
  );
}
