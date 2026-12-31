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
Each PNG contains both complete panes, side by side on desktop (1440 × 960)
and stacked on a touch tablet (820 × 1180) or phone (390 × 844). Each viewport
runs in light and dark with reduced motion. Playwright compares each stable
screenshot with a per-pixel color threshold of 0.1 and allows zero differing
pixels beyond that threshold.

## Coverage

The matrix has 222 images with 444 rendered panes. Each viewport and theme
includes 29 complete examples and eight additional states.

| Review area       | What to check                                                                                                                                                                             |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Complete examples | Matching accessible names, control values and pane dimensions. Check line breaks, alignment, axis labels and spacing on the narrower panes.                                               |
| Delivery          | Loading placeholder, first usable streaming revision, interrupted message and failed delivery. Only the failure offers Retry. Enter retries locally and Tab reaches the restored control. |
| Linked controls   | Selecting a table row updates the chart. Arrow keys change the reading period and the expanded disclosure shows its note.                                                                 |
| Geometry          | Moving the triangle vertex to the limit preserves its area. The pyramid rotates, resets, and keeps its orientation as the cut reaches the apex.                                           |

The [engine test](../../src/gallery.spec.ts) checks the public element catalog
and verifies the tags in each final frame. The browser test checks visible
primitive coverage, including all five input types, and compares the accessibility
trees and layout of both frameworks. To add an element, include a visible example
in the gallery and verify it with both checks.

## Review a change

1. Run the check first. Compare the expected, actual and diff PNGs under
   `output/playwright/answer-ui/gallery/`. On CI, download
   `answer-ui-browser-evidence-playground` from the failed run.
2. Check both frameworks, especially wrapping, chart labels, control sizes and
   colors. Fix unintended changes in the renderer or example.
3. For intended changes, regenerate the [baselines](baselines/) explicitly.
   When renaming or removing an example, also remove its old light and dark
   files from all three directories. The test rejects stale and missing files.
   Update mode writes new images and replaces images outside the comparison
   threshold. Images that already match stay untouched.

   ```sh
   npx nx test answer-ui --testFile=src/gallery.spec.ts --maxWorkers=2
   npx nx run answer-ui:visual:update
   git status --short -- libs/answer-ui/e2e/gallery/baselines
   npx nx run answer-ui:visual
   ```

4. Review the changed PNGs and include them with the corresponding code.
   The regular check mounts the baselines read-only. When upgrading Playwright,
   align the image in [check.sh](check.sh) with the lockfile and review the
   browser's rendering changes before accepting new snapshots.
