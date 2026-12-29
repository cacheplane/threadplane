# Answer UI gallery snapshots

Run from the repository root with the npm workspace installed and Docker running.

```sh
npx nx run answer-ui:visual
```

Nx builds the static playground. On first use Docker pulls the pinned Linux
Playwright image. Chromium and the file server run together inside the container
with external networking disabled. No API key, running development server or
host browser installation is needed. CI runs this same command in the Answer UI
playground lane.

The check reads every title from the [gallery](../../demo/gallery-data.ts),
opens a fresh page for that example and waits for both renderers to be ready.
Each PNG contains the complete Angular and React panes. The 27 examples have
four snapshots each, in light and dark at both desktop (1440 × 960) and touch
phone (390 × 844) sizes. Expect 108 images covering 216 rendered answers.
Motion is reduced. Playwright compares each stable screenshot with a per-pixel
color threshold of 0.1 and allows zero differing pixels beyond that threshold.

## Review a change

1. Run the check first. Compare the expected, actual and diff PNGs under
   `output/playwright/answer-ui/gallery/`. On CI, download
   `answer-ui-browser-evidence-playground` from the failed run.
2. Check both frameworks, especially wrapping, chart labels, control sizes and
   colors. Fix unintended changes in the renderer or example.
3. For intended changes, regenerate the [baselines](baselines/) explicitly.
   When renaming or removing an example, also remove its old light and dark
   files from both directories. The test rejects stale and missing files.

   ```sh
   npx nx run answer-ui:visual:update
   git status --short -- libs/answer-ui/e2e/gallery/baselines
   npx nx run answer-ui:visual
   ```

4. Review the changed PNGs and include them with the corresponding code.
   The regular check mounts the baselines read-only. When upgrading Playwright,
   align the image in [check.sh](check.sh) with the lockfile and review the
   browser's rendering changes before accepting new snapshots.
