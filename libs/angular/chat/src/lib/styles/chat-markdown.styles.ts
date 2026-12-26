// libs/angular/chat/src/lib/styles/chat-markdown.styles.ts
//
// Scoped to the `chat-streaming-md` element selector (not `:host`) because
// the component renders its nodes through a registry of child views.
// Keeping selectors prefixed with the element name preserves locality so
// these rules don't leak to other markup on the page.
//
// Covers the CommonMark + GFM surface: headings, paragraphs, links, lists
// (bullet/ordered/task), code (inline + fenced), blockquotes, horizontal
// rules, tables, images, bold (`strong`), italic (`em`), strikethrough
// (`del`/`s`).
// Every block sits alone in its chat-md-* host, so the first and last rules test
// the host's position. This note stays out of the string, which ships to browsers.
export const CHAT_MARKDOWN_STYLES = `
  chat-streaming-md {
    display: block;
    min-width: 0;
    overflow-wrap: anywhere;
    color: var(--tplane-chat-text);
    font-size: var(--tplane-chat-font-size);
    line-height: var(--tplane-chat-line-height);
    /* Code fill, leaning toward the separator: a visible grey on light themes; in dark themes,
       where the separator already matches surface-alt, the plain surface-alt it always was. */
    --chat-md-code-fill: color-mix(in srgb, var(--tplane-chat-surface-alt) 55%, var(--tplane-chat-separator));
  }

  /* Projected Markdown in a message bubble sits on the primary color. */
  .chat-message__bubble chat-streaming-md {
    --tplane-chat-text: var(--tplane-chat-on-primary);
    --tplane-chat-bg: var(--tplane-chat-primary);
    --tplane-chat-surface: var(--tplane-chat-primary);
    --tplane-chat-surface-alt: color-mix(in srgb, var(--tplane-chat-text) 10%, var(--tplane-chat-bg));
    --tplane-chat-text-muted: color-mix(in srgb, var(--tplane-chat-text) 75%, var(--tplane-chat-bg));
    --tplane-chat-separator: color-mix(in srgb, var(--tplane-chat-text) 20%, var(--tplane-chat-bg));
    --tplane-chat-focus-ring: var(--tplane-chat-text);
  }

  /* Headings */
  chat-streaming-md :is(h1, h2, h3, h4, h5, h6) {
    font-weight: 600;
    line-height: 1.25;
    margin: 1.25rem 0 0.75rem;
  }
  chat-streaming-md chat-md-heading:first-child > * { margin-top: 0; }
  chat-streaming-md h1 { font-size: 1.5em; font-weight: 700; }
  chat-streaming-md h2 { font-size: 1.25em; }
  chat-streaming-md h3 { font-size: 1.125em; }
  chat-streaming-md h4 { font-size: 1em; }
  chat-streaming-md :is(h5, h6) { font-size: var(--tplane-chat-font-size-sm); color: var(--tplane-chat-text-muted); }

  /* Paragraphs and inline emphasis */
  chat-streaming-md p { margin: 0 0 0.75rem; line-height: var(--tplane-chat-line-height); font-size: var(--tplane-chat-font-size); }
  chat-streaming-md chat-md-paragraph:last-child > p { margin-bottom: 0; }
  chat-streaming-md strong, chat-streaming-md b { font-weight: 700; }
  chat-streaming-md em, chat-streaming-md i { font-style: italic; }
  chat-streaming-md del, chat-streaming-md s { text-decoration: line-through; color: var(--tplane-chat-text-muted); }
  chat-streaming-md mark { background: var(--tplane-chat-surface-alt); padding: 0 2px; border-radius: var(--tplane-chat-radius-sm); }
  chat-streaming-md sub { font-size: 0.75em; vertical-align: sub; }
  chat-streaming-md sup { font-size: 0.75em; vertical-align: super; }

  /* Links */
  chat-streaming-md a { color: var(--tplane-chat-primary); text-decoration: underline; text-underline-offset: 2px; }
  .chat-message__bubble chat-streaming-md a { color: inherit; }
  chat-streaming-md a:hover { text-decoration-thickness: 2px; }

  /* Lists (CommonMark + GFM task lists) */
  chat-streaming-md ul, chat-streaming-md ol { margin: 0 0 0.75rem; padding-inline-start: 1.5rem; }
  chat-streaming-md ul { list-style: disc outside; }
  chat-streaming-md ol { list-style: decimal outside; }
  chat-streaming-md ul ul { list-style: circle outside; }
  chat-streaming-md ul ul ul { list-style: square outside; }
  chat-streaming-md li { margin: var(--tplane-chat-space-1) 0; }
  /* An inline wrapper around the block paragraph creates a marker-only line
     in Firefox. Keep the list item's content in one block flow. */
  chat-streaming-md li > chat-md-children { display: block; }
  chat-streaming-md li::marker { color: var(--tplane-chat-text-muted); }
  chat-streaming-md li chat-md-paragraph:not(:last-child) > p { margin-bottom: 0.25rem; }
  chat-streaming-md li chat-md-list > :is(ul, ol) { margin: 0.25rem 0 0; }

  /* Code (inline + fenced) */
  chat-streaming-md code {
    background: var(--chat-md-code-fill);
    border: 1px solid var(--tplane-chat-separator);
    color: var(--tplane-chat-text);
    padding: 1px var(--tplane-chat-space-1);
    border-radius: var(--tplane-chat-radius-sm);
    font-family: var(--tplane-chat-font-mono);
    /* 14px in body text: the sm step of the type scale. */
    font-size: 0.875em;
  }
  chat-streaming-md pre {
    background: var(--tplane-chat-surface-alt);
    color: var(--tplane-chat-text);
    padding: var(--tplane-chat-space-3) var(--tplane-chat-space-4);
    border-radius: var(--tplane-chat-radius-card);
    overflow-x: auto;
    font-family: var(--tplane-chat-font-mono);
    font-size: var(--tplane-chat-font-size-sm);
    line-height: 1.5;
    margin: 0 0 0.75rem;
  }
  chat-streaming-md pre code { background: transparent; border: 0; padding: 0; border-radius: 0; font-size: inherit; }
  chat-streaming-md chat-md-inline-code code { white-space: pre-wrap; }
  chat-streaming-md pre:focus-visible {
    outline: 2px solid var(--tplane-chat-focus-ring);
    outline-offset: -3px;
  }
  chat-streaming-md :is(chat-md-html, chat-md-math) pre {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  /* The code block is one framed card in the code fill. The frame is an overlay, so it takes no
     layout space and paints over the pre and title fills. */
  chat-streaming-md .chat-md-code {
    position: relative;
    margin: 0 0 0.75rem;
    border-radius: var(--tplane-chat-radius-card);
    overflow: hidden;
  }
  chat-streaming-md .chat-md-code::after {
    content: '';
    position: absolute;
    inset: 0;
    border: 1px solid var(--tplane-chat-separator);
    border-radius: var(--tplane-chat-radius-card);
    pointer-events: none;
  }
  chat-streaming-md .chat-md-code > pre { margin: 0; background: var(--chat-md-code-fill); }
  /* Keep the horizontal scrollport clear of Copy, even at the end of a long line. */
  chat-streaming-md .chat-md-code:has(> pre:first-child ~ chat-md-code-copy) {
    padding-right: 2.75rem;
    min-height: 2.75rem;
    background: var(--chat-md-code-fill);
  }
  chat-streaming-md .chat-md-code__title + pre { border-top-left-radius: 0; border-top-right-radius: 0; }
  /* A fence's title="..." heads the block: one muted line, with Copy in the same row. */
  chat-streaming-md .chat-md-code__title {
    background: var(--chat-md-code-fill);
    color: var(--tplane-chat-text-muted);
    /* The separator token disappears on surface-alt in dark themes; a muted tint shows in both. */
    border-bottom: 1px solid color-mix(in srgb, var(--tplane-chat-text-muted) 22%, transparent);
    padding: var(--tplane-chat-space-2) 2.75rem var(--tplane-chat-space-2) var(--tplane-chat-space-4);
    font-family: var(--tplane-chat-font-mono);
    font-size: var(--tplane-chat-font-size-xs);
    line-height: 1.5rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* In the title row Copy is a quiet, always-visible toolbar button, centred on the row. */
  chat-streaming-md .chat-md-code__title ~ * .chat-md-code__copy {
    top: 0.25rem;
    border-color: transparent;
    background: transparent;
    opacity: 1;
  }
  chat-streaming-md .chat-md-code__title ~ * .chat-md-code__copy:hover {
    background: color-mix(in srgb, var(--tplane-chat-text-muted) 14%, transparent);
  }
  chat-streaming-md .chat-md-code__copy {
    position: absolute;
    top: 0.375rem;
    right: 0.375rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    padding: 0;
    border: 1px solid var(--tplane-chat-separator);
    border-radius: var(--tplane-chat-radius-sm);
    background: var(--tplane-chat-surface);
    color: var(--tplane-chat-text-muted);
    cursor: pointer;
    opacity: 0;
    transition: opacity var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
  }
  chat-streaming-md .chat-md-code:hover .chat-md-code__copy,
  chat-streaming-md .chat-md-code__copy:focus-visible,
  chat-streaming-md .chat-md-code__copy[data-copied] { opacity: 1; }
  chat-streaming-md .chat-md-code__copy:hover { color: var(--tplane-chat-text); }
  chat-streaming-md .chat-md-code__copy:focus-visible { outline: 2px solid var(--tplane-chat-focus-ring); outline-offset: 2px; }
  @media (hover: none) { chat-streaming-md .chat-md-code__copy { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { chat-streaming-md .chat-md-code__copy { transition: none; } }

  /* Blockquote */
  chat-streaming-md blockquote {
    border-inline-start: 3px solid var(--tplane-chat-separator);
    padding-block: 0.25rem;
    padding-inline: 0.75rem 0;
    margin: 0 0 0.75rem;
    color: var(--tplane-chat-text-muted);
  }
  chat-streaming-md blockquote > :last-child { margin-bottom: 0; }

  /* Horizontal rule */
  chat-streaming-md hr {
    border: none;
    border-top: 1px solid var(--tplane-chat-separator);
    margin: 1rem 0;
  }

  /* Tables (GFM) */
  chat-streaming-md table {
    border-collapse: collapse;
    margin: 0 0 0.75rem;
    width: 100%;
    font-size: var(--tplane-chat-font-size-sm);
  }
  /* A relative size would compound inside the smaller table text (13.68px). */
  chat-streaming-md table code { font-size: var(--tplane-chat-font-size-xs); }
  chat-streaming-md thead { background: var(--tplane-chat-surface-alt); }
  chat-streaming-md th, chat-streaming-md td {
    border: 1px solid var(--tplane-chat-separator);
    padding: 6px 10px;
    text-align: start;
    vertical-align: top;
  }
  chat-streaming-md th { font-weight: 600; }
  /* Component-rendered table: chat-md-table becomes a horizontally-scrollable
     wrapper for the inner <table>; row/cell elements stay layout-transparent
     so the browser's table layout takes over. Without this overflow wrapper,
     wide tables push their parent container past the viewport horizontally. */
  chat-streaming-md chat-md-table {
    display: block;
    overflow-x: auto;
    max-width: 100%;
    margin: 0 0 0.75rem;
    /* Scroll cue: a soft shadow shows at an edge only while more table lies
       beyond it (the "local" covers scroll with the content and hide the
       "scroll" shadows at the ends). Touch devices hide scrollbars. */
    background:
      linear-gradient(to right, var(--tplane-chat-bg) 30%, transparent) left center / 24px 100% no-repeat local,
      linear-gradient(to left, var(--tplane-chat-bg) 30%, transparent) right center / 24px 100% no-repeat local,
      radial-gradient(farthest-side at 0 50%, color-mix(in srgb, var(--tplane-chat-text) 22%, transparent), transparent) left center / 12px 100% no-repeat scroll,
      radial-gradient(farthest-side at 100% 50%, color-mix(in srgb, var(--tplane-chat-text) 22%, transparent), transparent) right center / 12px 100% no-repeat scroll;
  }
  chat-streaming-md chat-md-table:focus-visible {
    outline: 2px solid var(--tplane-chat-focus-ring);
    outline-offset: -2px;
  }
  chat-streaming-md chat-md-table-row { display: contents; }
  chat-streaming-md chat-md-table-cell { display: contents; }
  chat-streaming-md chat-md-table > table { margin: 0; }
  /* Task-list items: checkbox + first paragraph render inline; subsequent
     blocks (sub-lists, multi-paragraph items) flow normally below. */
  chat-streaming-md li.chat-md-list-item--task {
    list-style: none;
    margin-inline-start: -1.25rem;
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
  }
  chat-streaming-md li.chat-md-list-item--task { position: relative; }
  /* The disabled input stays as the accessible checkbox; the box below draws
     its state from the tokens (native disabled styling is too faint). */
  chat-streaming-md li.chat-md-list-item--task > input.chat-md-task-input {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  chat-streaming-md .chat-md-task-box {
    flex: 0 0 auto;
    box-sizing: border-box;
    width: 14px;
    height: 14px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1.5px solid var(--tplane-chat-text-muted);
    border-radius: var(--tplane-chat-radius-sm);
    margin-block-start: calc(0.5lh - 7px);
  }
  chat-streaming-md .chat-md-task-box--checked {
    border-color: var(--tplane-chat-text);
    background: var(--tplane-chat-text);
    color: var(--tplane-chat-bg);
  }
  chat-streaming-md .chat-md-task-box svg { width: 10px; height: 10px; display: block; }
  @media (forced-colors: active) {
    chat-streaming-md .chat-md-task-box { border-color: CanvasText; }
    chat-streaming-md .chat-md-task-box--checked { background: CanvasText; color: Canvas; }
  }
  /* The chat-md-children wrapper around list-item content takes remaining width */
  chat-streaming-md li.chat-md-list-item--task > chat-md-children {
    flex: 1 1 auto;
    min-width: 0;
  }
  /* Tight task items: only the FIRST paragraph aligns inline with the
     checkbox (margin collapsed). Subsequent paragraphs/blocks keep their
     normal vertical spacing so multi-block items render readably. */
  chat-streaming-md li.chat-md-list-item--task > chat-md-children > chat-md-paragraph:first-child > p {
    margin: 0;
  }

  /* Media */
  chat-streaming-md img { max-width: 100%; height: auto; border-radius: var(--tplane-chat-radius-card); }
  /* Broken-image fallback: muted pill showing alt text + icon. Triggered
     when <img> fires (error). Caught by live browser smoke — prior impl
     showed only the browser's broken-image icon with no readable alt. */
  chat-streaming-md .chat-md-image--broken {
    display: inline-flex;
    align-items: center;
    gap: var(--tplane-chat-space-2);
    padding: 0.25rem 0.5rem;
    background: var(--tplane-chat-surface-alt);
    border: 1px dashed var(--tplane-chat-separator);
    border-radius: var(--tplane-chat-radius-card);
    font-size: 0.9em;
    color: var(--tplane-chat-text-muted, currentColor);
    opacity: 0.85;
  }
  chat-streaming-md .chat-md-image__icon { font-size: 1em; line-height: 1; }
  chat-streaming-md .chat-md-image__alt { font-style: italic; }
  /* Math (KaTeX). Display math is a centered block that scrolls horizontally
     on overflow; the raw fallback (KaTeX missing or invalid LaTeX) reads as
     monospace so the source delimiters look intentional. */
  chat-streaming-md .chat-md-math--display { display: block; margin: 0.5em 0; overflow-x: auto; }
  chat-streaming-md .chat-md-math--raw { font-family: var(--tplane-chat-font-mono, ui-monospace, monospace); }
`;
