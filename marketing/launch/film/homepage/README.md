# Homepage illustrations

Run these commands from `marketing/launch/film` with FFmpeg (including libx264)
on your path. The website serves the rendered assets directly.

```sh
npm ci
npm run check
node homepage/render.mjs --proof
node homepage/render.mjs
```

Use `--proof` to inspect 16 frames per composition in `tmp/homepage`. Omit it to
write silent H.264 clips and PNG posters to `apps/website/public/media/capabilities`.
Pass composition IDs to update just one pair, for example
`node homepage/render.mjs visible-light visible-dark`.

Each scene shares one timeline across palettes. Keep the 480 × 320 drawing
grid, use time in seconds and return to the opening pose at seven seconds.
The typeface comes from the 0.4.0 film assets. The Cinetic spring in
`../motion.tsx` handles press feedback. Keep the camera and resting text
fixed, especially during pauses for reading.

Review both themes at phone and desktop widths. Check the reset at the end
of each loop, and choose a readable poster in `render.mjs` for visitors who
prefer reduced motion.
