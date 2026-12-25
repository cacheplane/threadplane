/**
 * Welcome suggestion prompts shown in each mode's empty state. Kept in
 * one file so all three modes ship the same list — and so adding a
 * suggestion (e.g. one that exercises tables, code blocks, etc.) is a
 * single-file change.
 *
 * Two-tier surface:
 *   - FEATURED_SUGGESTIONS — 3 curated prompts shown as chips above the
 *     fold. Each picks a distinct capability path so a first-time
 *     visitor sees breadth in one glance: markdown streaming, tool use
 *     with citations, and a GenUI surface render.
 *   - MORE_SUGGESTIONS — the remaining 14 prompts, surfaced behind a
 *     "More prompts" dropdown rendered by WelcomeSuggestionsComponent.
 */
export interface WelcomeSuggestion {
  /**
   * Stable key for `?featured=`. Deliberately NOT derived from the label at
   * runtime: the homepage links to these ids, so renaming a label must not
   * silently break a link. Change an id only if you also update its consumers.
   */
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly description: string;
}

export const FEATURED_SUGGESTIONS: readonly WelcomeSuggestion[] = [
  // 1. GenUI surface render — the canonical demo's most differentiating capability
  {
    id: 'generative-ui-contact-form',
    label: 'Generative UI: contact form',
    value:
      'Show me a contact form with fields for name, email address, subject, and a multi-line message, plus a Send button.',
    description: 'Streams a form the model builds; you can fill it in and submit.',
  },

  // 2. Markdown / streaming showcase
  {
    id: 'tell-me-about-coral',
    label: 'Tell me about coral reefs',
    value: 'Tell me about coral reefs',
    description: 'Streams a rich markdown response — headings, bullets, and emphasis.',
  },

  // 3. Tool use + citations
  {
    id: 'angular-signals-search-and',
    label: 'Angular signals — search and cite',
    value:
      'Use the search tool to find authoritative information about Angular signals, then explain what they are and when to use them. Cite each source inline as [^doc-id] using the document `id` field returned by the tool.',
    description: 'Calls a search tool and weaves inline citations into the reply.',
  },
];

export const MORE_SUGGESTIONS: readonly WelcomeSuggestion[] = [
  {
    id: 'write-a-haiku-about',
    label: 'Write a haiku about Angular',
    value: 'Write a haiku about Angular',
    description: 'Quick streaming output — good for checking latency.',
  },
  {
    id: 'list-5-productivity-tips',
    label: 'List 5 productivity tips',
    value: 'List 5 productivity tips, in markdown bullets.',
    description: 'Renders a markdown bullet list in the streaming bubble.',
  },
  {
    id: 'compare-signals-rxjs-and',
    label: 'Compare signals, RxJS, and zone.js',
    value:
      'Show me a table comparing Angular signals, RxJS, and zone.js — three columns: name, mental model, when to use.',
    description: 'Renders a markdown comparison table across three columns.',
  },
  {
    id: 'explain-promises-with-code',
    label: 'Explain promises with code',
    value: 'Explain JavaScript promises with a fenced code block in TypeScript.',
    description: 'Shows the syntax-highlighted code block renderer.',
  },
  {
    id: 'solve-a-multi-step',
    label: 'Solve a multi-step puzzle',
    value:
      'Three friends start with 14 apples. They share them so each gets a different prime number of apples and one gets exactly twice as many as another. How many does each get? Walk through your reasoning step by step.',
    description: 'Try Effort = high — shows step-by-step chain-of-thought output.',
  },
  {
    // The id is linked from the website (`section-media.ts`); keep it stable.
    id: 'approve-before-a-destructive',
    label: 'Approve before a destructive action',
    // Byte-identical to HERO_PROMPTS[0]: the demo runs the hero's scenario.
    value: 'Clean up our old database backups, anything older than 90 days.',
    description: 'Lists the backups, then pauses for your approval before deleting any.',
  },
  {
    id: 'dispatch-a-research-subagent',
    label: 'Dispatch a research subagent',
    value:
      'Use the research subagent to investigate the history and motivation behind Angular standalone components, then report back with a concise summary.',
    description: 'Parent delegates work to a subagent and streams back the result.',
  },
  {
    id: 'generative-ui-feedback-form',
    label: 'Generative UI: feedback form',
    value:
      'Build me an interactive feedback form with a name field, a 1–5 rating picker, and a Submit button.',
    description: 'Renders an interactive form with a rating input and Submit button.',
  },
  {
    id: 'generative-ui-settings-card',
    label: 'Generative UI: settings card',
    value:
      'Render a settings card with a toggle for dark mode, a language dropdown (English / Spanish / French), and a Save button.',
    description: 'Composes toggle, dropdown, and button components into a card.',
  },
  {
    id: 'generative-ui-poll',
    label: 'Generative UI: poll',
    value:
      'Create a quick poll asking "Which front-end framework do you prefer?" with options Angular, React, Vue, and Svelte, plus a Vote button.',
    description: 'Renders a live-vote poll component you can interact with.',
  },
  {
    id: 'generative-ui-media-product',
    label: 'Generative UI: media product card',
    value:
      'Render a product card with: a header image at the top, a tab strip with two tabs ("Overview" and "Specs"). Under Overview show a Row containing an icon and a short description Text. Under Specs show a List of feature bullets each prefixed with a small icon. Below the tabs add a primary "Add to cart" Button.',
    description: 'Combines image, tabs, icons, and list into a rich product card.',
  },
  {
    id: 'generative-ui-booking-surface',
    label: 'Generative UI: booking surface with modal',
    value:
      'Render a booking surface: a heading "Book your trip", a DateTimeInput for travel date, a horizontal divider, then a Row containing two Cards (one for departure city, one for return city) each with a TextField. Below the Row add a primary "Continue" Button whose action opens a Modal containing a confirmation Column with a summary Text and Confirm / Cancel Buttons.',
    description: 'Multi-component layout ending in a confirmation modal.',
  },
  {
    id: 'smoke-media-layout-kitchen',
    label: 'Smoke: media + layout kitchen sink',
    value:
      'Render a Card containing a Tabs component with two tabs labeled "Media" and "Layout". Under the Media tab show a Column containing: a header Image (use https://placehold.co/600x300/4f8df5/ffffff.png as the URL), an Icon (any icon name from the canonical set, e.g. star), a short Text caption, an AudioPlayer (use https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3 as the URL), and a Video (use https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4 as the URL). Under the Layout tab show: a Row containing two Text components separated by a vertical Divider, then a horizontal Divider, then a List of three Text bullet items, then a Column containing two Text components.',
    description: 'Exercises image, audio, video, divider, row, and list primitives.',
  },
  {
    id: 'smoke-interactive-form-kitchen',
    label: 'Smoke: interactive form kitchen sink',
    value:
      'Render a Card titled "Profile setup" containing a Column with: a TextField for display name, a Slider for "experience years" (range 0-30), a CheckBox for "subscribe to newsletter", a DateTimeInput for birthday (date only), a ChoicePicker for "favorite frameworks" with options Angular, React, Vue, Svelte using the multipleSelection variant, a horizontal Divider, a Row containing a primary "Save" Button and a secondary "Open details" Button whose action opens a Modal with a Column containing a Text summary and a Close Button.',
    description: 'Exercises every interactive input type plus a modal flow.',
  },
];

/** All plain-chat prompts in their original order. */
export const WELCOME_SUGGESTIONS: readonly WelcomeSuggestion[] = [
  ...FEATURED_SUGGESTIONS,
  ...MORE_SUGGESTIONS,
];

/**
 * Trip-planning starters featured when App mode is on (the map cockpit is on
 * screen) — they seed an itinerary the agent then builds out via the frontend
 * client tools, so they match what the user is looking at. Plain chat keeps the
 * broad capability prompts above (see `suggestionsForAppMode`).
 */
export const ITINERARY_SUGGESTIONS: readonly WelcomeSuggestion[] = [
  {
    id: 'plan-a-long-weekend',
    label: 'Plan a long weekend in Paris',
    value: 'Plan a long weekend in Paris',
    description: 'Agent builds a day-by-day itinerary you watch appear on the map.',
  },
  {
    id: '3-days-in-tokyo',
    label: '3 days in Tokyo with great food',
    value: '3 days in Tokyo with great food',
    description: 'Streams a food-forward trip and plots each stop live.',
  },
  {
    id: 'a-week-on-the',
    label: 'A week on the California coast',
    value: 'A week on the California coast',
    description: 'Lays out a multi-day route the agent edits on the cockpit map.',
  },
];

/**
 * Pick the featured chip + "More prompts" set for the current context.
 *
 * - App mode ON (map cockpit visible): feature the trip-planning starters —
 *   they drive the itinerary panel + map. The broad capability prompts trail.
 * - App mode OFF (plain chat): keep this demo's EXISTING capability surface
 *   (GenUI / streaming / tool-use + citations, then the "More prompts" set).
 */
export function suggestionsForAppMode(
  appModeOn: boolean,
  featuredId?: string,
): {
  readonly featured: WelcomeSuggestion;
  readonly more: readonly WelcomeSuggestion[];
} {
  const pool = appModeOn
    ? [...ITINERARY_SUGGESTIONS, ...WELCOME_SUGGESTIONS]
    : WELCOME_SUGGESTIONS;

  // `featuredId` arrives from a URL, so it is untrusted input. Treat it as a
  // KEY, never as content: an id we do not recognise falls back to the default
  // rather than rendering anything the link supplied. That is what stops a
  // crafted link from putting arbitrary words inside the demo UI.
  const requested = featuredId ? pool.find((s) => s.id === featuredId) : undefined;
  const featured = requested ?? pool[0];

  return { featured, more: pool.filter((s) => s.id !== featured.id) };
}
