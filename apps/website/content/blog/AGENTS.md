# Writing and building Threadplane blog posts

This guide is for agents who plan, write, build or review a post in this folder. Read all of it before you start. It covers what the blog is for, how a post is shaped, the figure kit, and the checks a post must pass. It links to the voice guide and the weekly content skill rather than repeating them.

## 1. What the blog is for

We are building the best learning site for agentic UI developers. A post teaches one idea that a developer building agent interfaces can use, and shows it working.

Brian's bar for every post: a reader should find it "extremely high quality, detailed presentation, focused, and also very informative. Polished." They should leave impressed.

What that means in practice:

- One idea per post, stated in the first paragraph and kept to the end.
- Every claim is true of the code today. The reader should be able to run what the post describes.
- Where there is behaviour to feel (a race, a retry, a stream, a choice), show it with a figure the reader can operate, not a paragraph about it.
- Nothing decorative. A figure, an animation or a control earns its place by explaining something.

The two reference posts are `apps/website/content/blog/2026-12-18-traces-vs-raw-message-history.mdx` (six figures, a full explainer) and `apps/website/content/blog/2026-12-18-threadplane-0-4-0.mdx` (a release post with a lead video and two interactive figures). Read both before building figures.

## 2. Before writing

1. Brainstorm the post with Brian. Agree the idea, the reader, and which claims get figures before drafting. If he isn't available, draft anyway, list your open questions at the top of the PR description, and don't merge: a merged post goes live at its `publishAt`.
2. Read `docs/gtm/voice.md`. It governs the blog register: contractions, warmth, about 1,000 words for most posts, question-style H2s. Do not restate it here or in the post.
3. Check the five newest posts in this folder so the post doesn't repeat a topic.
4. Ground every claim. Find where the feature lives and read it: the packages under `libs/`, the runnable apps under `examples/` and `cockpit/`, and the docs under `apps/website/content/docs`. If a number, label or receipt appears in the post, it must appear in the source. Show React and Angular both where the feature supports both.
5. Never invent an anecdote, a customer, a quote or a measurement. Never name a competitor in a tracked file.

## 3. Shape of a post

- Name the file `YYYY-MM-DD-<slug>.mdx` in this folder. The date is the publish date and matches the `date` field; the slug is the URL (`/blog/<slug>`). The loader reads only `.mdx` files here.
- Open with the point. The first paragraph says what the reader will understand by the end.
- H2s are questions the reader would ask ("What happens after you click Approve?"). Claims live in figure captions, not headings.
- Running text sits in a 600px column. Code, tables and media get 720px. Figures can be `text` (600px), `wide` (860px) or `full` (the whole article column). The widths are tokens in `apps/website/src/styles/blog-post.css`.
- Aim for a figure every 400 to 700 words where there is something to see. Use interactivity only where there is behaviour to feel; a static figure is fine when the point is a structure.
- End with something the reader can do: a link to run the example, a docs page, or `next` in the frontmatter.
- Give every component prop in MDX as a string, like `<Figure number="2">`. The MDX renderer removes every `{…}` expression, in blog posts and docs pages alike, so `number={2}` arrives as nothing and the figure reads "Figure .". Unit specs don't see it; only a built page does. Code fences are unaffected.

## 4. The figure kit

Everything lives in `apps/website/src/components/blog/figures/`. Styles live in `apps/website/src/styles/blog-figures.css`. Posts use figures from MDX by name; the names are registered in `apps/website/src/components/blog/blog-mdx-components.tsx`.

| Piece | Use it for |
|---|---|
| `Figure` | The frame for every figure: a number, a required full-sentence caption, a width. A blank caption fails the build. |
| `ChatReplay` | A conversation that plays turn by turn, with events, a decision card and an announced result. |
| `TraceTimeline` | Nested spans on a time axis, with pins, and an optional Play that sweeps a marker. |
| `BeforeAfter` | Two states side by side. Server component, no JavaScript. |
| `TrialGrid` | Many runs of the same prompt as a grid of outcomes. Server component. |
| `CodeResult` | Code beside its result, switched by a radio group of cases, with highlight bands on the lines that matter. |
| `SideBySide` | Labelled panes, such as the React and Angular versions of the same code, side by side when the figure is wide and stacked below. Server component; put each fence in a `SideBySidePane`, and wrap it in a `Figure` written in the post, like `<Figure number="2" width="full" caption="…">`. |
| `useRadioGroup` | A radio group with one tab stop and arrow keys. Takes an `initial` choice, which is also the no-JavaScript state. |
| `useReplay` | Step-through state for a figure that plays a sequence. |
| `leadFigure` | Frontmatter key for a figure that opens the post above the contents rail, registered in `apps/website/src/components/blog/figures/lead-figures.tsx`. |

Prefer a kit piece when it fits: `ChatReplay`'s decision card already shows an agent pausing for a person. Even a post that uses only kit pieces gets its own folder under `figures/` holding the `scenario.ts` its figures read and the `scenario.spec.ts` that checks it. (The traces post predates this rule; its checks live in `apps/website/src/lib/blog-flight-search-examples.spec.ts`.)

### Adding a post-specific figure

1. Make a folder for the post, for example `figures/release-0-4-0/`.
2. Put every value the figures show in one `scenario.ts` in that folder.
3. Write the figure as a component that reads only from the scenario. Use `'use client'` only if it needs state.
4. Register it so it loads on demand. Export the post's client figures from an `index.ts` in its folder, then from `apps/website/src/components/blog/figures/lazy-figures.tsx` through `next/dynamic`, importing from that index so the post loads its figures as one chunk. Then add them to the MDX map or the lead-figure map. A static import of a client figure ships its code to every post and every docs page; `apps/website/e2e/blog-figure-loading.spec.ts` checks that it doesn't.
5. Add its styles to `blog-figures.css` under a comment naming the post and figure number.

## 5. Truth: one scenario, checked by a test

Each post's figures read from one scenario module, and a spec checks that module three ways:

- **Against the post.** Every number, label and receipt the prose states is in the scenario, and nothing the prose states contradicts it.
- **Against the source it shows.** If a figure claims to show an example, read the example's files in the spec and compare. `apps/website/src/components/blog/figures/release-0-4-0/scenario.spec.ts` reads the Strands example and the json-render dashboard example, and runs the dashboard's own spec validator on the figure's elements.
- **Against itself.** Code samples in a post can run in a spec, as `apps/website/src/lib/blog-flight-search-examples.spec.ts` does for the traces post.

If an example changes, the post's test fails, and the post gets updated. Label data as illustrative only where a reader could take it for a measurement; an example that is plainly an example needs no label.

## 6. Every figure must

- Have a full-sentence caption in Brian's voice that states the point.
- Render a meaningful first state on the server. That state is what readers without JavaScript, RSS readers and crawlers see.
- Be operable by keyboard. When a control disappears (an Approve button becomes a receipt), move focus to what replaced it.
- Announce each result once. Moving focus to a result announces it, so a result that takes focus sits outside any live region. A result that appears while focus stays put (a toggle, a step in a timeline) goes in a polite live region or a `role="status"` element. A server log under a figure is not a live region.
- Honour `prefers-reduced-motion`: no sweeps or autoplay; show the end state.
- Stack at 320px without clipping or sideways page scroll. Code blocks scroll inside themselves.
- Keep every padding, margin and gap on the 4px grid. `apps/website/e2e/spacing-grid.spec.ts` audits it; add the post's route to its `ROUTES`.
- Use whole string literals for user-facing text. `apps/website/src/lib/public-copy.spec.ts` scans every string literal under `src/`.
- Use `useId` for ids inside a figure. `Figure` builds its caption id from the figure's number, so figure numbers must be unique on a page. No inline styles except custom properties.

## 7. Frontmatter and art

Fields are defined in `apps/website/src/lib/blog.ts`:

- `title`, `description`, `date`, `tags`, `author` (a key in `apps/website/src/lib/blog-authors.ts`).
- `publishAt`: when the post goes live; set from the weekly skill's `blog` slot.
- `featured`, `draft`, `next` (`{ label, href }` for the end-of-post next step).
- `cover`: one of the motifs in `apps/website/src/lib/blog-covers.ts` (`records`, `stack`, `flow`, `grid`, `orbit`, `split`). Leave it out to get the archive's rotation.
- `leadFigure`: the key of a registered lead figure.
- `image`: the picture feeds show; defaults to the post's first image.
- `ogImage`: a hand-made 1200x630 share card. Most posts don't need one.

The generated share card (`apps/website/src/app/blog/[slug]/opengraph-image.tsx`) shows the title, the post's cover art, and the author's photo and name. Brian's photo is `apps/website/public/authors/brian-love.jpg`; the same bytes sit beside the share-card route and in `marketing/assets/authors/`, and a test keeps the copies identical. Social cards from `marketing/assets` show it when the card's `author` sets `photo: 'brian-love'`.

## 8. Verify before you say it's done

Run these, read the output, and report what you ran.

1. Unit tests for what you touched (from `apps/website`: `npx vitest run <path>`), then the website suite, `npx nx test website --skip-nx-cache`, and `npx nx lint website`. If the machine is loaded and docs or sitemap tests time out, rerun with `-- --maxWorkers=3` before treating anything as a regression.
2. A production build, which is the only step that typechecks: delete `apps/website/.next/dev`, then `GROWTH_FORM_POLICY=growth_v1 npx nx build website --skip-nx-cache`.
3. Serve it: from `dist/apps/website`, `GROWTH_FORM_POLICY=growth_v1 npx next start -p 3100`.
4. Browser tests against that server, from `apps/website`: `BASE_URL=http://localhost:3100 npx playwright test e2e/blog.spec.ts e2e/spacing-grid.spec.ts e2e/blog-figure-loading.spec.ts` plus the post's own spec (see `apps/website/e2e/blog-release-post.spec.ts` for the shape: figures in order at 320, 768 and 1440, each interaction, and the no-JavaScript reading).
5. Weight: `node apps/website/scripts/measure-blog-weight.mjs http://localhost:3100 /blog/<slug> /blog/build-a-streaming-chat-ui-in-angular-with-langgraph /docs`. The middle path is a plain post, one with no figures; another post's figures would hide what yours add. Measure "before" on a production build of the commit your branch started from, then "after" on yours. It's a regression if a docs page loads more than before, if a plain post loads any figure code, or if a figured post loads anything beyond its own figure chunks. A plain post does grow a little with each figure you register, because the shared registry and the MDX map gain an entry. That growth is expected, and it should stay small.
6. Look at the post at 320, 1024 and 1440 wide, and at its share card at `/blog/<slug>/opengraph-image`.

Two traps:

- CI's browser tests run against `next dev`, not a production build. A no-JavaScript or chunk-splitting test must skip unless `BASE_URL` is set or `WEBSITE_E2E_MODE=production`, as the existing specs do.
- A stale `apps/website/.next/dev` breaks the production build and e2e. Delete it first.

## 9. Hand-off

- Captions and every prose change go to Brian as drafts. He approves the words.
- The PR lists the calls you made on his behalf, the weight before and after, and screenshots or share-card samples where the look changed.
- Scheduling, the dev.to cross-post and the social posts that link to the post go through `marketing/cowork/week/SKILL.md`. The post goes live at `publishAt` once its PR merges, so it must be fully approved before anything is pushed.
