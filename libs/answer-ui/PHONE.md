# Answer UI on a phone

Use the [reference gallery](DEVELOPMENT.md#composing-a-linked-answer) to test the same local answer in Angular and React. The exercise changes an actual 3D section, recovers an interrupted recipe and waits for touch input in two Pretable tables. It needs no credentials, model or cloud device service.

## Check the browser engines first

From the workspace root, with Playwright WebKit and Chromium installed, run

```sh
npx nx run answer-ui:phone
```

The default check uses loopback and touch emulation at 375 × 812. It verifies gallery control sizes, the visible section and the updated answer after each tap. It also checks that the server refuses the editor, model endpoint and workspace files. Report this run as emulation.

## Check the actual device

Connect the computer and phone to the same trusted private Wi-Fi. Supply the computer's private IPv4 address. For example, if the computer uses `192.168.1.20`, run

```sh
npx nx run answer-ui:phone --args="--host=192.168.1.20"
```

1. Open the printed URL on the phone. The link expires after 15 minutes. Keep it private. The temporary HTTP server serves the gallery build and check script on the selected interface. Leave the development server on loopback.
2. Wait for the page to move the cutting plane to the apex and retry a failed recipe in both frameworks. A failure shows the stage where it stopped.
3. Tap **Tuesday** in the Angular table. Then tap **Tuesday** in the React table. Each tap must update the corresponding answer to **Tuesday · 5 km**. The check requires touch events. Scrolling to a row or typing Enter does not complete it.
4. Confirm **Passed** on the phone and `passed` in the terminal. The server accepts only named progress stages and closes on success. Stop it early with Ctrl+C.

Record the revision, device model, OS, browser, orientation and result separately from emulation. If the exercise stalls, verify that both devices can reach one another, reload the page and start from the first table. A phone on guest Wi-Fi may be isolated from the computer. Use a new link for the next device.
