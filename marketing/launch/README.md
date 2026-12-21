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

[Film source](film/releases/0.4.0/Film.tsx) uses a frozen approval capture, the website marks and a small subset of Cinetic motion helpers. See [credits](film/releases/0.4.0/CREDITS.md), [motion license](film/CINETIC-LICENSE) and [font license](film/releases/0.4.0/assets/OFL.txt). Remotion has its own license.

## Make another release

1. Copy `film/releases/0.4.0` to a new version directory. Set `export LAUNCH_RELEASE=0.5.0` in each shell, using your directory name. Remove `published` in the copy of `release.json` so the studio uses your render and your own audio. Update title, fps, poster frame, frame markers and ordered shot labels. The first shot starts at zero. The end frame is exclusive. Optional impact names reference frame markers.
2. Add `narration.vtt` beside the manifest. Use plain WebVTT with blank lines between cues, no IDs or settings and times like `00:00:01.680 --> 00:00:05.050`. The prompter, review and exports share these words and timestamps. Update them after the final read.
3. Edit the copied composition and credits. For fresh UI, run `npx playwright install chromium` and `npx nx run launch-studio:capture`. This renders scripted data through the React cockpit examples. Inspect `out/captures/` and copy only the images the new film needs into its assets directory.
4. Render, serve and record. To preview a different cut of matching duration, set `LAUNCH_PREVIEW` to its absolute MP4 path before starting the server. Restart the server after changing metadata or narration.
5. Use Python 3 and the original synth cue for a first mix, or supply your own aligned AAC. Replace the example offset with the one from the take. Listen to the full raw take first. If speech crosses either boundary, adjust the picture, offset and cues before mixing. The mix covers the picture duration.

```sh
export LAUNCH_VOICE="$HOME/Downloads/take-1-Voice.webm"
export LAUNCH_LEAD=3.012
npx nx run launch-studio:mix
export LAUNCH_MIX="$PWD/marketing/launch/out/$LAUNCH_RELEASE/mix.m4a"
npx nx run launch-studio:export
```

Review the MP4 with captions and inspect the poster. Publish the MP4, PNG and WebVTT to the blog. Use the MP4, poster and reviewed SRT for [native X and LinkedIn uploads](../cowork/week/SKILL.md#native-video-posts). Once published, set `published` to the path under `apps/website/public/blog` without the file extension to reuse those assets.

## Verify

```sh
npx playwright install chromium
npx nx run launch-studio:smoke
FULL_TAKE=1 npx nx run launch-studio:smoke
```

The short test seeks near the end. The full test plays through and saves a synthetic voice in the ignored output directory. Both use a simulated microphone. Check the physical input separately before a real recording.
