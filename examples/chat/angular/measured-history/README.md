# Measured history browser checks

This production fixture exercises the experimental Angular history window with a mock agent. Playwright serves the compiled files through request interception. No running server, credentials or backend are needed.

From the repository root, with the workspace dependencies installed, run

```sh
npx playwright install chromium firefox webkit
npx tsc -p examples/chat/angular/measured-history/tsconfig.spec.json
npx nx run examples-chat-angular:build-measured-history
npx playwright test --config examples/chat/angular/measured-history/playwright.config.ts
```

Rebuild the fixture after changing the Angular library or fixture source. To run one engine, append `--project=firefox` or another project name to the final command.

The stress case opens 240 reasoning sections in a 480-message thread and visits them again in reverse. It checks the rendered bodies, accessibility state and peak mounted row count at a fixed viewport. The original 240-message cases cover rich Markdown, clipboard writes, height changes, keyboard navigation, and edit acceptance, replacement or refusal. On hosts where WebKit skips ordinary buttons on Tab, the test uses Option+Tab for full keyboard navigation.

The mutation cases use 241 messages, change the snapshot above and below the reader, and switch to a thread that reuses message IDs. The command cases exercise the version and regeneration controls. The observer test checks eviction and teardown across repeated chat mounts.

Focus the Conversation region and press Home or End to enter the first or last message. Up and Down move between messages, including rows outside the current window. Keyboard shortcuts inside editors and buttons keep their native behavior. The suite checks accessible names, list positions, focus and status text. Manual screen reader testing is still useful for speech and browse-mode behavior.

This is a correctness suite. Timing comparisons belong in the benchmark harness.

## Experimental message navigation

This fixture tests the same opt-in directive with both renderers. The default chat mounts the full transcript. To try measured history, add `providers: [ɵprovideMeasuredHistory()]` to the wrapper component. Both names with the `ɵ` prefix are local experiments and may change.

```ts
import { Component, input, viewChild } from '@angular/core';
import { ChatComponent, ɵChatNavigation, type Agent } from '@threadplane/angular/chat';

@Component({
  imports: [ChatComponent, ɵChatNavigation],
  template: '<chat chatNavigation [agent]="agent()" />',
})
export class SearchableChat {
  readonly agent = input.required<Agent>();
  readonly nav = viewChild.required(ɵChatNavigation);

  reveal(id: string) {
    return this.nav().scrollToMessage(id, { focus: true });
  }
}
```

In a template, `<chat chatNavigation #nav="chatNavigation" [agent]="agent()" />` exposes the command as `nav.scrollToMessage(id)`. Omit `focus` to keep typing in a search box. A focused jump targets the row or its open editor. The chat centers the result when possible, aligns tall rows at the top and uses its normal bottom proximity rule to resume following. Use `ChatComponent.scrollToBottom()` to return to the newest content explicitly.

The promise settles after Angular reconciles the pending render and applies the scroll. It does not wait for future image loads or streaming updates.

| Result | Meaning |
|---|---|
| `scrolled` | The row was revealed, including when already in view. |
| `not-found` | No standalone row exists for this ID. The caller owns any history fetch. Grouped tool results have no row. |
| `superseded` | A newer jump, return to latest, chat teardown or session change took precedence. |
| `unavailable` | The chat has no usable viewport, for example while hidden. |

To run only these cases, append `--grep scrollToMessage` to the Playwright command above. The fixture uses `?case=mutations&full` for the default renderer and `?case=mutations&measured` for measured history.
