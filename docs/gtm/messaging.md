# Messaging — Threadplane

> Operational doc. Hero copy, proof rows, comparison framing, launch lines. Edited by humans as we iterate. The durable category claim lives in [gtm.md §2](../../gtm.md).

## Shared positioning

Threadplane is the open-source UI layer for AI agents. Help people follow progress, inspect generated views, make decisions and return to saved work inside their own applications. The backend owns execution and persistence.

Introduce frameworks on [Angular](https://threadplane.ai/angular) and [React](https://threadplane.ai/react). Explain workflow decisions on [human approvals](https://threadplane.ai/human-in-the-loop) and [durable threads](https://threadplane.ai/durable-threads). Use shared pages for outcomes and architecture. Reserve framework and package specifics for the relevant examples, tutorials and install instructions.

## Positioning for Angular teams

> For Angular teams building AI agents on LangGraph, AG-UI, or custom backends, Threadplane is the open-source thread-plane for agents: it turns streaming agent events into production-ready Angular experiences: chat, durable threads, interrupts, subagents, planning, memory, generative UI, fallbacks, observability, and tests. Unlike React-first agent UI stacks or raw streaming SDKs, Threadplane is Angular-native, DI-friendly, design-system-first, self-hostable, and built for enterprise Angular apps.

## Homepage and discovery

Lead with **The open source (and free) threadplane for agents**. Keep the homepage focused on what people can do across frameworks and runtimes. Link to both the [React quickstart](https://threadplane.ai/docs/react/getting-started/quickstart) and the [Angular quickstart](https://threadplane.ai/docs/angular/getting-started/quickstart). Explain React’s source-build requirements in setup guidance. Use [Angular AI chat UI](https://threadplane.ai/chat) for that specific product search.

The homepage install dialog and the generative UI demo follow the selected framework. The Angular tab shows versioned commands. The React tab explains how to build from source. Shared copy lives in `apps/website/src/lib/positioning.ts` and install commands in `apps/website/src/lib/installation.ts`.

## The five durable differentiation points

Repeat across the site, comparison pages, and content.

1. **Native framework bindings.** Angular uses signals and dependency injection. React reads snapshots from an application-owned session with a hook. Describe the current availability of each integration.
2. **Complete agent UI, not just stream plumbing.** Messages, status, errors, tool progress, interrupts, branching/history, thread persistence, reload, fallbacks, tests.
3. **Generative UI that respects the enterprise design system.** Approved components from your design system; no arbitrary code shipping.
4. **Enterprise OSS posture.** MIT, no app/runtime content telemetry by default, no required cloud, self-hosting, optional paid support/SLA.
5. **Production patterns, not demo candy.** Real auth, real backends, observability, error boundaries, fallback strategies, CI/CD, load/chaos patterns, runbooks.

## Risk-cleanup copy changes (Spec 2)

- "No telemetry" → "**App telemetry off by default**" with link to `libs/telemetry/README.md` for the minimal opt-out package install ping.
- "All Angular versions" (pricing) → **real compatibility matrix** with supported/experimental/planned/unsupported.
- Describe A2UI support as **Basic 1.0 for standalone Angular and React surfaces** and **v0.9 for built-in chat integrations**. The [current protocol](https://a2ui.org/specification/v1.0-a2ui/) uses `"1.0"`. The [v0.9.1 protocol](https://a2ui.org/specification/v0.9.1-a2ui/) used by the flight examples keeps `"v0.9"` on the wire.
- "Threadplane" → **"Threadplane"** (category sweep, with care for substring overlap per existing memory note).

## Contact page (Direction A.v2, locked)

**Headline:** Talk to an engineer.

**Subhead:** *Tell us what you're shipping. We'll reply within one business day — usually with code, not a calendar invite.*

**SLA card:** *Brian or someone on the team replies personally — from a real inbox, not `noreply@`. We read every message.*

**Alt-channel row (below form):** docs · GitHub issues · Discord.

**Trust signal:** GitHub star count pill. No logo wall.

**Fields:** email (required) + name, company, message (all optional). No stack dropdown, no company size, no "how did you hear." Optional fields feed enterprise-qualification when present.

Hidden attribution fields (populated by URL params + referrer): `source_page`, `track`, `cta_id`, `paper`, `referrer_host`.

## Comparison page framing (Spec 3)

| Alternative           | Threadplane positioning vs. them |
|-----------------------|---------------------------------|
| `@langchain/angular`  | "Use it for the stream. Use Threadplane for the production Angular UI, design-system rendering, fallbacks, thread UX, testing, and enterprise patterns." |
| Hashbrown             | "Hashbrown is great for browser-running agents and LLM-driven frontend tools; Threadplane is for LangGraph/AG-UI/A2UI-backed enterprise agent workflows with production chat, approvals, threads, observability, and runtime adapters." |
| A2UI renderer         | "A2UI renderer support is table stakes; Threadplane adds Angular app integration, fallback behavior, design-system registry patterns, thread/chat UX, and enterprise hardening." |

## Launch narrative (Spec 6 spine)

> Angular teams are building agents, but the last mile is still messy: streaming state, tool progress, interrupts, durable threads, subagents, planning, memory, generated UI, fallbacks, and tests. React has mature examples. Backend agent frameworks have protocols. Angular teams need something that speaks Signals, DI, templates, standalone components, and enterprise design systems. Threadplane is the MIT-licensed thread-plane for agents: it connects LangGraph, AG-UI, A2UI, and custom backends to production-ready Angular surfaces.

## Avoid

- "The Threadplane for LangChain." (Competes directly with `@langchain/angular`; narrows the story.)
- "Enterprise Angular agent framework." (Reads sales-first.)
- "We're building the React of Angular agents." (Doesn't land for our buyer.)
- Logo walls of unrelated F500s on the contact page.
- Progressive multi-step qualification forms.
