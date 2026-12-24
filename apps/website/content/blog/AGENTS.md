# Writing and building Threadplane blog posts

This guide is for agents who plan, write, build, rewrite or review a post in this folder. Read all of it before you start. It covers what the blog is for, how a post reads, how it looks, the figure kit, and the checks a post must pass. It links to the voice guide and the weekly content skill rather than repeating them.

The order of work: agree the idea (2), find the truth by running it (5), build the figures (6 to 8), write the post around them (3, 4), verify (11), open the PR (12). Rewriting an old post adds section 9. Doing several at once adds section 10.

## 1. What the blog is for

We are building the best learning site for agentic UI developers. A post teaches one idea that a developer building agent interfaces can use, and shows it working.

Brian's bar for every post: a reader should find it "extremely high quality, detailed presentation, focused, and also very informative. Polished." They should leave impressed.

What that means in practice:

- One idea per post, stated in the first paragraph and kept to the end.
- Every claim is true of the code a reader installs today. They should be able to run what the post describes.
- Where there is behaviour to feel (a race, a retry, a stream, a choice), show it with a figure the reader can operate, not a paragraph about it.
- Nothing decorative. A figure, an animation or a control earns its place by explaining something.

Read these before you build:

- `apps/website/content/blog/2026-12-18-traces-vs-raw-message-history.mdx`: a full explainer with six figures.
- `apps/website/content/blog/2026-05-28-human-in-the-loop-langgraph-agents-in-angular.mdx`: a tutorial with two figures from recorded runs.
- `apps/website/content/blog/2026-12-18-threadplane-0-4-0.mdx`: a release post with a lead video.

## 2. Pick one idea

Write a brief before you write a paragraph:

- **The idea**, in one sentence a reader could repeat to a colleague. "How to build approvals in Angular" is a topic. "Resuming runs the paused node again from the top" is an idea.
- **The reader**, and what they already tried.
- **The figures**, and which claim each one proves.
- **What stays out**, with the post or docs page that covers it.

Agree it with Brian. If he isn't available, draft anyway, list your open questions at the top of the PR description, and don't merge.

### Which post owns which idea

Each idea has one home. Link to it instead of explaining it again, and don't rebuild its figure. Add a row for every new post; a test checks that no post is missing.

| Post | Its idea |
|---|---|
| `build-a-streaming-chat-ui-in-angular-with-langgraph` | A streamed reply is one message that keeps changing; read progress from the run. Buffering proxies. |
| `build-fullstack-agentic-angular-apps-using-ag-ui` | An AG-UI server owes one ID per message, events in order and an ending. |
| `human-in-the-loop-langgraph-agents-in-angular` | A resume runs the paused node again, so ask in one node and act in the next. |
| `human-in-the-loop-ag-ui-agents-in-angular` | An approval is a question answered once; which clicks reach the server. |
| `react-ag-ui-approvals` | An answer belongs to one exact pause. Stale cards and dropped connections. |
| `when-should-an-agent-ask-a-human` | When a pause is worth it, and the rule lives in the tool. |
| `angular-chat-app-tutorial-with-ag-ui` | The browser owns the tools. |
| `angular-chat-app-tutorial-with-langchain-langgraph` | Many conversations: the active thread in the URL, and a sidebar. |
| `build-an-aws-strands-agent-ui-in-angular-with-ag-ui` | A Strands agent behind AG-UI, ready for AgentCore. |
| `react-langgraph-agent-ui` | Who owns the session in React. |
| `one-agent-backend-two-frontends` | One agent, an Angular app and a React app. |
| `what-inject-agent-returns` | What the injected agent holds during a turn. |
| `what-changes-when-the-runtime-changes` | Which lines change when the runtime does, and how each one pauses. |
| `we-measured-the-runtime-swap` | What broke when one session met three runtimes. |
| `why-do-agent-ui-libraries-require-a-runtime` | What a UI library's own server does, and where those jobs can go. |
| `agentic-ui-in-angular-production-patterns` | Read the run as state, and design for each failure. |
| `durable-agent-interfaces` | After a dropped connection: Retry, Check status and what to keep. |
| `debugging-angular-agent-ui-ag-ui-devtools` | Find the event that never arrived. |
| `what-fixture-replay-cant-catch` | Replay removes time, and the bugs that need it. |
| `langgraph-subgraphs-when-to-split` | A subgraph is an observable boundary, not a state boundary. |
| `what-is-a-trajectory-model` | A reply can look right when a step was wrong. Ask a trajectory model one small fact at a time, and let code combine the answers. |
| `traces-vs-raw-message-history` | Records tell you what happened; the app decides what a guess may do. |
| `storage-for-reinforcement-learning` | Late outcomes need two timestamps. |
| `agent-ui-beyond-chat` | One task, three surfaces. |
| `json-render-vs-a2ui-choosing` | Choose a generative UI format by who owns the surface. |
| `ag-ui-vs-webmcp` | Two ways to call a function in the page, pointing opposite ways. |
| `what-is-a-threadplane` | The name, and what connects screens to long work. |
| `threadplane-earns-grade-a-hvtrust` | What a supply-chain grade measures. |
| `threadplane-0-1-0` | Release: one contract. |
| `threadplane-0-3-0` | Release: AG-UI 1.0 run endings. |
| `threadplane-0-4-0` | Release: React and Angular. |

## 3. How it reads

`docs/gtm/voice.md` governs the register. Read it, and one or two of Brian's own posts it names. These are the parts drafts get wrong most often:

- Write the way Brian talks: contractions, "Let's", one sentence per line, short words. Zero to two emoji from the voice guide's list.
- Open with the point. No "In this post", no scene, no history.
- **Never put a first-person event in Brian's mouth that didn't happen.** "I built it three ways and counted" is a claim about Brian. Opinions are fine ("I'd rather", "I don't like"), and so is "here's the same graph built three ways".
- No stagey fragments, no hype, no summing-up line at the end of a section. If a line sounds like a caption for a slide, cut it.
- Say a thing once. If the figure shows it, the prose adds what the figure can't: why it happens, or what to do about it.
- Never invent a customer, a quote or a measurement. Never name a competitor in a tracked file.

Keep prose between about 800 and 1,500 words, not counting code. Tutorials sit at the lower end because the code carries them. If you need more, you probably have two ideas.

### The shape of a post

1. **The idea**, in the first paragraph.
2. **What we'll do**, in a sentence or two. A tutorial adds the version line, such as "This version targets **Threadplane 0.4.0** on Angular 20–22", and `## Goals` with three to five bullets.
3. **Sections with question headings** the reader would ask ("Where should the refund go?"). The answer starts in the first line. Claims live in figure captions, not headings.
4. **What still needs care**: the server-side checks, the production limits. Short.
5. **`## Conclusion`**, which restates the idea in a few lines and links to the one or two posts to read next.
6. **An invitation**, not a call to action: "let me know where your stream gets stuck".

Order code by what the reader needs to believe next, not by file. Show React and Angular both where the feature supports both and the post isn't about one of them.

## 4. How it looks

- Name the file `YYYY-MM-DD-<slug>.mdx` in this folder. The date is the publish date and matches the `date` field; the slug is the URL (`/blog/<slug>`). The loader reads only `.mdx` files here.
- The page gives you the header, the contents rail built from your H2s, the byline and the Keep reading cards. Don't rebuild any of them in a post.
- Running text sits in a 600px column. Code, tables and media get 720px. Figures can be `text` (600px), `wide` (860px) or `full` (the whole article column). The widths are tokens in `apps/website/src/styles/blog-post.css`.
- Aim for a figure every 400 to 700 words where there is something to see. Two good figures are enough for most posts.
- Figures replace screenshots. A screenshot goes stale, can't be read at 320px and says nothing to a screen reader. `<DocsDemoVideo>` shows a running example when the reader needs to see the real app.
- End with something the reader can do: `next` in the frontmatter, pointing at a docs page or a runnable example.
- Give every component prop in MDX as a string, like `<Figure number="2">`. The MDX renderer removes every `{…}` expression, in blog posts and docs pages alike, so `number={2}` arrives as nothing and the figure reads "Figure .". Unit specs don't see it; only a built page does. Code fences are unaffected.

## 5. Truth: run it, record it, check it

Reading the source isn't enough. Several published posts described behaviour the code didn't have, and they were wrong in ways that only running them showed. So:

1. **Find where the feature lives and run it**: the packages under `libs/`, the runnable apps under `examples/` and `cockpit/`, and the docs under `apps/website/content/docs`.
2. **Record what happened.** `apps/website/scripts/blog-capture/README.md` explains how to serve the example graphs with a scripted model and record real runs into a `capture.json` beside the figure. Commit the script and the recording.
3. **Put every value the figures show in one `scenario.ts`**, in the post's folder under `apps/website/src/components/blog/figures/`.
4. **Check the scenario in `scenario.spec.ts`** against:
   - the recording, replayed through the real session. `apps/website/src/components/blog/figures/testing/replay-ag-ui.ts` and `apps/website/src/components/blog/figures/testing/replay-langgraph.ts` do that;
   - the source it shows. If a figure or a code block claims to be an example's code, read the example's file and compare. If you changed the code to teach it better, say "adapted from" in the post and run your version;
   - the post. Check at least that it uses each figure and quotes the scenario's strings exactly. Go through the remaining numbers and labels by hand, once, with the recording open.
5. **Run the post's own code, commands included.** Paste each shell command as a reader would, from the folder the post names. Then press every button the chat gives you, Regenerate and Edit included: a simplified server can stream perfectly and still break those. `apps/website/src/components/blog/figures/ag-ui-approvals/scenario.spec.ts` takes the component class out of the post and presses its buttons against a replayed session. Before you open the PR, compile the post's Angular or React code in a scratch folder against the *published* packages it names, with strict templates on. The code on main is often ahead of what `npm install` gives a reader. Then follow the post from an empty folder in your head: every import, key, port and proxy it needs is either in the post or behind a link.

If an example changes, the post's test fails, and the post gets updated. Label data as illustrative only where a reader could take it for a measurement; an example that is plainly an example needs no label.

The tutorials name a release in `apps/website/src/components/blog/figures/tutorial-release.ts`. When it moves, rerun the published-package check for every post that uses it before changing the number.

## 6. The figure kit

Everything lives in `apps/website/src/components/blog/figures/`. Styles live in `apps/website/src/styles/blog-figures.css`. Posts use figures from MDX by name; the names are registered in `apps/website/src/components/blog/blog-mdx-components.tsx`.

| Piece | Use it for |
|---|---|
| `Figure` | The frame for every figure: a number, a required full-sentence caption, a width. A blank caption fails the build. |
| `ChatReplay` | A conversation that plays turn by turn, with events, a decision card and an announced result. |
| `ChatRows` | The rows a chat shows at one moment, in the same look, inside a figure of your own. |
| `Stepper` | `useStepper` and `StepperControls`: Start over, Back, Next and Play through a fixed sequence, such as the events of a run. |
| `TraceTimeline` | Nested spans on a time axis, with pins, and an optional Play that sweeps a marker. |
| `BeforeAfter` | Two states side by side. Server component, no JavaScript. |
| `TrialGrid` | Many runs of the same prompt as a grid of outcomes. Server component. |
| `CodeResult` | Code beside its result, switched by a radio group of cases, with highlight bands on the lines that matter. |
| `SideBySide` | Labelled panes, such as the React and Angular versions of the same code, side by side when the figure is wide and stacked below. Server component; put each fence in a `SideBySidePane`, and wrap it in a `Figure` written in the post, like `<Figure number="2" width="full" caption="…">`. |
| `useRadioGroup` | A radio group with one tab stop and arrow keys. Takes an `initial` choice, which is also the no-JavaScript state. |
| `useReplay` | Step-through state for a figure that plays a sequence with timed turns. |
| `InlineCode` | Renders backtick spans in a scenario string as code. From `apps/website/src/components/blog/figures/ask-a-human/inline-code.tsx`. |
| `leadFigure` | Frontmatter key for a figure that opens the post above the contents rail, registered in `apps/website/src/components/blog/figures/lead-figures.tsx`. |

Reuse the shared class families before writing new ones: `.blog-rt-*` for a row of choices over two panes, `.blog-stream-*` for events beside a chat, `.blog-chat-*` for anything that looks like the chat.

### Choosing the right kind

- **"What if I did it the other way?"** A radio group over cases. One question, two to five answers.
- **"What happens when?"** A stepper over a recorded run.
- **"What will my click do?"** A small live card with a log of what each press sent.
- **"How do these fit together?"** A static picture. No controls.

Open every figure on the state that surprises. The late answer, the double refund, the half-streamed reply: that's the first thing a reader sees, and the only thing a reader without JavaScript sees.

When a figure is a picture of a page, draw its buttons as text. A button that does nothing is a broken button.

### Adding a post-specific figure

1. Make a folder for the post, for example `figures/langgraph-approvals/`. Even a post that uses only kit pieces gets one, for its scenario and spec.
2. Write the figure as a component that reads only from the scenario. Use `'use client'` only if it needs state.
3. Register it so it loads on demand. Export the post's client figures from an `index.ts` in its folder, then from `apps/website/src/components/blog/figures/lazy-figures.tsx` through `next/dynamic`, importing from that index so the post loads its figures as one chunk. Then add them to the MDX map or the lead-figure map. A static import of a client figure ships its code to every post and every docs page.
4. Add its styles at the end of `blog-figures.css` under a comment naming the post and figure number. Collapse to one column with 16px padding at 767px.

## 7. Every figure must

- Have a full-sentence caption in Brian's voice that states the point. Someone who reads only the captions should get the post's argument.
- Render a meaningful first state on the server. That state is what readers without JavaScript, RSS readers and crawlers see.
- Be operable by keyboard. When a control disappears (an Approve button becomes a receipt), move focus to what replaced it.
- Announce each result once. Moving focus to a result announces it, so a result that takes focus sits outside any live region. A result that appears while focus stays put (a toggle, a step in a timeline) goes in a polite live region or a `role="status"` element. A server log under a figure is not a live region.
- Honour `prefers-reduced-motion`: no sweeps or autoplay; show the end state.
- Stack at 320px without clipping or sideways page scroll. Code blocks scroll inside themselves.
- Keep every padding, margin and gap on the 4px grid. `apps/website/e2e/spacing-grid.spec.ts` audits it; add the post's route to its `ROUTES`.
- Use whole string literals for user-facing text. `apps/website/src/lib/public-copy.spec.ts` scans every string literal under `src/`.
- Use `useId` for ids inside a figure. `Figure` builds its caption id from the figure's number, so figure numbers must be unique on a page. No inline styles except custom properties.

## 8. Frontmatter and art

Fields are defined in `apps/website/src/lib/blog.ts`:

- `title`, `description` (at most 160 characters, and it states the idea), `date`, `tags`, `author` (a key in `apps/website/src/lib/blog-authors.ts`).
- `publishAt`: when the post goes live; set from the weekly skill's `blog` slot.
- `featured`, `draft`, `next` (`{ label, href }` for the end-of-post next step).
- `cover`: one of the motifs in `apps/website/src/lib/blog-covers.ts` (`records`, `stack`, `flow`, `grid`, `orbit`, `split`). Leave it out to get the archive's rotation.
- `leadFigure`: the key of a registered lead figure.
- `image`: the picture feeds show; defaults to the post's first image.
- `ogImage`: a hand-made 1200x630 share card. Most posts don't need one.

The generated share card (`apps/website/src/app/blog/[slug]/opengraph-image.tsx`) shows the title, the post's cover art, and the author's photo and name. Brian's photo is `apps/website/public/authors/brian-love.jpg`; the same bytes sit beside the share-card route and in `marketing/assets/authors/`, and a test keeps the copies identical. Social cards from `marketing/assets` show it when the card's `author` sets `photo: 'brian-love'`.

## 9. Rewriting an old post

- The slug, `title` and `date` stay, because people link to them and search results show them. The body can change completely, and so can the `description`.
- Reread the whole post first and test its claims against a real run. List what was wrong in the PR.
- Find the idea the post was really about. Cut the rest, or link to the post or docs page that covers it.
- Delete the screenshots your figures replace, along with any script or component that only they used. Search first: something else may link to them.
- Check who depends on the post: `git grep <slug>` across `apps`, `marketing` and `scripts`. `apps/website/src/lib/blog-tutorial-examples.spec.ts` compares the first `ts` block of two tutorials with a third post, and quotes a recorded transcript.
- Keep links from other posts true. If one points here for something you cut, change it.

## 10. Several posts in one go

- Group posts that share a scenario, and open one PR per group. Three to five posts is a good size.
- Write all the briefs first and read them side by side. Overlap is easy to fix there and expensive to fix in finished figures.
- Append to the shared files (`lazy-figures.tsx`, `blog-mdx-components.tsx`, `blog-figures.css`, `spacing-grid.spec.ts`) under a comment naming the batch, so parallel branches merge cleanly.
- Give the group one browser spec, `blog-<group>.spec.ts`. Copy the shape of `apps/website/e2e/blog-foundations.spec.ts`: two figures at 320, 768 and 1440, each interaction, only its own code loaded, and the reading without JavaScript.
- If agents work in parallel, each gets its own worktree, its own port and its own posts. A production build, a server and a browser run together use most of a laptop's memory, so take a machine-wide lock around them: `mkdir /private/tmp/threadplane-blog-build.lock` before (wait if it exists), `rmdir` after, also on failure.

## 11. Verify before you say it's done

Run these, read the output, and report what you ran.

1. Unit tests for what you touched (from `apps/website`: `npx vitest run --config vite.config.mts <path>`), then the website suite, `npx nx test website --skip-nx-cache`, and `npx nx lint website`. If the machine is loaded and docs or sitemap tests time out, rerun with `-- --maxWorkers=3` before treating anything as a regression.
2. A production build, which is the only step that typechecks: delete `apps/website/.next/dev`, then `GROWTH_FORM_POLICY=growth_v1 npx nx build website --skip-nx-cache`.
3. Serve it: from `dist/apps/website`, `GROWTH_FORM_POLICY=growth_v1 npx next start -p 3100`.
4. Browser tests against that server, from `apps/website`: `BASE_URL=http://localhost:3100 npx playwright test e2e/blog.spec.ts e2e/blog-flagship.spec.ts e2e/spacing-grid.spec.ts e2e/blog-figure-loading.spec.ts` plus the post's own spec.
5. Weight: `node apps/website/scripts/measure-blog-weight.mjs http://localhost:3100 /blog/<slug> /blog/traces-vs-raw-message-history /blog /docs`. Measure "before" on a production build of the commit your branch started from, then "after" on yours. The traces post stands for every post you didn't touch: it grows a little with each figure you register, because the shared registry and the MDX map gain an entry, and that growth should stay well under a kilobyte per figure. It's a regression if `/blog` or a docs page loads more than before, or if a post loads any figure code beyond its own.
6. Look at the post at 320, 1024 and 1440 wide, and at its share card at `/blog/<slug>/opengraph-image`. Operate every control once.
7. Have someone who didn't write it review it: another agent with this guide, the post and the example's source, asked to find false claims, invented events and lines Brian wouldn't write.

Two traps:

- CI's browser tests run against `next dev`, not a production build. A no-JavaScript or chunk-splitting test must skip unless `BASE_URL` is set or `WEBSITE_E2E_MODE=production`, as the existing specs do.
- A stale `apps/website/.next/dev` breaks the production build and e2e. Delete it first.

## 12. Hand-off

The PR description has:

- The idea, the reader and the figures of each post, in two or three lines.
- For a rewrite: what was cut, what was wrong, and the word count before and after.
- The calls you made on Brian's behalf.
- Page weight before and after, and what you ran with its result.

Then:

- Captions and every prose change go to Brian as drafts. He approves the words. Send him pictures of the figures; he may be reading on his phone.
- Merging publishes. A rewrite, or a post with no `publishAt`, is live as soon as the site deploys. A post with a future `publishAt` stays hidden until then and needs nothing more from anyone. So don't merge without his yes, or his standing "merge on green" for that PR.
- Scheduling, the dev.to cross-post and the social posts that link to the post go through `marketing/cowork/week/SKILL.md`. The dev.to converter handles only plain markdown and `<Callout>`, so a post with figures needs its own copy for `add-blog`: same file name, in `tmp/marketing/week/<week>/`, with each figure replaced by its caption in italics and a link to the post.
