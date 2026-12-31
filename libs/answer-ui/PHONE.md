# Answer UI on a phone

Use the [reference gallery](DEVELOPMENT.md#composing-a-linked-answer) to test the same local answer in Angular and React. The exercise takes six touch gestures across the two panes. It needs no credentials, model or cloud device service.

## Check the browser engines first

From the workspace root, with Playwright WebKit and Chromium installed, run

```sh
npx nx run answer-ui:phone
```

The default check stays on loopback. WebKit and Chromium each run at 375 × 812 in light mode and 320 × 640 in dark mode with reduced motion requested. Playwright finds the controls by role and name and taps them. The page checks for sideways scrolling, 44 × 44 CSS pixel touch targets, the section description, the failure notice, focus after Retry and the selected table row. The server also refuses requests for the editor, model endpoint and workspace files.

Run the [two offline apps](../../cockpit/render/answer-ui/README.md#verify-both-clients) to check keyboard navigation, recovery from worker loss and touch edits during streaming. Record browser checks as emulation. DOM checks alone cannot tell you what a screen reader spoke.

## Check the actual device

Connect the computer and phone to the same trusted private Wi-Fi. Supply the computer's private IPv4 address. For example, if the computer uses `192.168.1.20`, run

```sh
npx nx run answer-ui:phone --args="--host=192.168.1.20"
```

1. Open the printed URL on the phone. The link expires after 15 minutes. Keep it private. The temporary HTTP server serves the gallery build and check script on the selected interface. Leave the development server on loopback.
2. Follow the banner. Each task starts in Angular and repeats in React. Tap the far right of **Cut height** to reach **4**. The section should shrink to a point.
3. When the recipe shows **This interactive block is unavailable**, tap **Retry**. The recovered answer starts at **240 g flour**.
4. Tap **Tuesday** in each table when prompted. Check that the row is selected and the answer shows **Tuesday · 5 km**. Scrolling to a row or typing Enter does not complete the touch check.
5. Confirm **Passed** on the phone and `passed` in the terminal. The server accepts only named progress stages and closes on success. Stop it early with Ctrl+C.

If the exercise stalls, check that the devices can reach one another and reload the page to start over. Guest Wi-Fi may isolate devices. Use a fresh link after success or expiry.

## Check speech and zoom separately

Keep the completed page open. Turn on VoiceOver or TalkBack. In **Walking distances** find **Tuesday** in each pane. Check that you hear its selected state. Activate **Wednesday** and confirm that the selected state moves and the answer reads **Wednesday · 4 km**. Rotate the phone, enlarge text or use 200% page zoom where available, and check that you can still reach both tables, read the distances and change the selection.

In the [offline apps](../../cockpit/render/answer-ui/README.md), use a screen reader with a keyboard. Check that **Copies** has a name and value, that editing it does not repeat the revision announcement and that **Stop answer** announces the stop and returns focus to **Restart**. In **Room planner**, move **People** to its minimum before changing **Rooms**. Listen for the instruction to adjust Rooms first and verify that People stays focused at 4.

Record one result per device and framework in the release review. Include the candidate revision, date, device and OS, browser version, theme, orientation, zoom and screen reader. Mark touch, speech and zoom separately as passed, failed or untested. For a failure record the stage, expected behavior and observation. Omit the temporary URL and any credentials.
