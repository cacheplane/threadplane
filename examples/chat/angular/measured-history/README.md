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

The stress case opens 240 reasoning sections in a 480-message thread and visits them again in reverse. It checks the rendered bodies, accessibility state and peak mounted row count at a fixed viewport. The remaining cases use 240 messages. They cover rich Markdown, clipboard writes, height changes, keyboard navigation, and edit acceptance, replacement or refusal. On hosts where WebKit skips ordinary buttons on Tab, the test uses Option+Tab for full keyboard navigation.

This is a correctness suite. Timing comparisons belong in the benchmark harness.
