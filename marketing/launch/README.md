# Launch studio

Record a voice track against a release film in desktop Chrome. The studio runs on loopback. It keeps takes in the browser until you download them. **Save Voice before reloading or closing the tab.** No account, agent server or model key is needed.

## Try the shipped film

Use Node 22.18+ or 24.2+, npm and the repository root for these commands.

```sh
npm ci
npx nx serve launch-studio
```

Open [Studio](http://127.0.0.1:8741/) or [Shot review](http://127.0.0.1:8741/review). Set `PORT` to change the port. The default release reads the published 0.4.0 video and reviewed WebVTT directly from the blog.

1. In review, play the opening, select a shot to isolate it or play the whole film.
2. In Studio, adjust the type size and rehearse. Select the input, click **Check mic**, and confirm the meter responds. Rehearsal releases the mic.
3. **Record** mutes the film. Speak after the countdown. Recording starts three seconds before playback and continues for three seconds after it ends. Stop ends a take immediately.
4. Listen back, save the isolated voice and note the displayed film start offset. A browser that supports video capture also offers a rough picture-and-voice preview. Keep original takes outside Git.

## Rebuild 0.4.0

Install FFmpeg and ffprobe on PATH. The renderer has its own lockfile. Its first run can download a headless browser.

```sh
npm ci --prefix marketing/launch/film
npx nx run launch-studio:render
npx nx run launch-studio:export
```

Render type-checks the composition and produces a silent 1080p picture. Export copies the approved Take 3 AAC stream from the published movie, selects frame 128 for the poster and exports the reviewed narration as WebVTT and SRT. Find the four deliverables in `marketing/launch/out/0.4.0/`. Re-encoding can change picture bytes. The blog remains untouched.

[Film source](film/releases/0.4.0/Film.tsx) uses the website marks and a small subset of Cinetic motion helpers. The updated booking scene previews experimental A2UI Foundation controls added after the 0.4.0 tag. To refresh it, run `npx nx run launch-studio:capture` and review `flight.png`, `nonstop.png` and `approve.png` in `out/captures/`. Copy those three together into `film/releases/0.4.0/assets/`. Check pointer alignment in the render if a control moved. See [credits](film/releases/0.4.0/CREDITS.md), [motion license](film/CINETIC-LICENSE) and [font license](film/releases/0.4.0/assets/OFL.txt). Remotion has its own license.

## Make another release

Follow the [release checklist](../../docs/RELEASE.md#prepare-the-launch-film). Use the bare version from the release PR in every shell. From the repository root, with the dependencies above installed, run this once per release.

```sh
export LAUNCH_RELEASE="${v:?Set v to the release PR version}"
npx nx run launch-studio:init
```

This creates `marketing/launch/film/releases/$LAUNCH_RELEASE/` from the 0.4.0 reference. It copies the editable scenes, assets and narration for timing, leaves the published soundtrack disconnected and refuses to overwrite an existing project. To resume, set the variable again and skip init.

1. Update the title, fps, poster frame, frame markers and ordered shot labels in `release.json`. The first shot starts at zero. The end frame is exclusive. Optional impact names reference frame markers.
2. Replace the reference script in `narration.vtt` beside the manifest. Use plain WebVTT with blank lines between cues, no IDs or settings and times like `00:00:01.680 --> 00:00:05.050`. The prompter, review and exports share these words and timestamps. Update them after the final read.
3. Edit the copied composition and credits. For fresh UI, run `npx playwright install chromium` and `npx nx run launch-studio:capture`. This renders scripted data through the React cockpit examples. Inspect `out/captures/` and copy only the images the new film needs into its assets directory.
4. Run `npx nx run launch-studio:render`, then `npx nx serve launch-studio` and [record](#try-the-shipped-film). To preview a different cut of matching duration, set `LAUNCH_PREVIEW` to its absolute MP4 path before starting the server. Restart the server after changing metadata or narration. Render again after picture changes.
5. Use Python 3 and the original synth cue for a first mix, or supply your own aligned AAC. Replace the example offset with the one from the take. Listen to the full raw take first. If speech crosses either boundary, adjust the picture, offset and cues before mixing. The mix covers the picture duration.

```sh
export LAUNCH_VOICE="$HOME/Downloads/take-1-Voice.webm"
export LAUNCH_LEAD=3.012
npx nx run launch-studio:mix
export LAUNCH_MIX="$PWD/marketing/launch/out/$LAUNCH_RELEASE/mix.m4a"
npx nx run launch-studio:export
```

## Publish the approved cut

Use [the release checklist](../../docs/RELEASE.md#publish-the-release-film) for publication timing. Review the exported MP4 with captions and inspect the poster. Set `post` to the blog MDX filename without `.mdx`, including its date. Copy the approved files from the same export.

```sh
base="threadplane-${LAUNCH_RELEASE:?Set the release version}"
out="marketing/launch/out/$LAUNCH_RELEASE"
dest="apps/website/public/blog/${post:?Set the blog filename stem}"
mkdir -p "$dest"
cp -n "$out/$base.mp4" "$out/$base-poster.png" "$out/$base.en.vtt" "$dest/"
```

The copy skips existing files. Compare them before replacing an earlier cut. Follow the [0.4.0 blog embed](../../apps/website/content/blog/2026-12-18-threadplane-0-4-0.mdx) for controls, accessible label, poster, captions, fallback link and summary. Use `/blog/<post>/<base>` for the URL stem.

Set `published` in the new manifest to `<post>/<base>` using the actual values without an extension. Unset `LAUNCH_PREVIEW` and `LAUNCH_MIX`, restart the studio and run `npx nx run launch-studio:smoke`. Verify the published assets play. The blog VTT is now the narration source. Remove the redundant draft `narration.vtt` after comparing the two.

Commit the MDX, its three public assets and the reviewed version directory together. Keep recordings and intermediate outputs local. Retain the approved MP4, poster and reviewed SRT outside any disposable worktree for [native X and LinkedIn uploads](../cowork/week/SKILL.md#native-video-posts).

## Verify

```sh
npx playwright install chromium
npx nx run launch-studio:smoke
FULL_TAKE=1 npx nx run launch-studio:smoke
```

The short test seeks near the end. The full test plays through and saves a synthetic voice in the ignored output directory. Both use a simulated microphone. Check the physical input separately before a real recording.
