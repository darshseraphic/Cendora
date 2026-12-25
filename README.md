# Cendora v0.7.3

Cendora is a Chrome extension with Music and Osho listening modes.

## Install in Chrome (important)

This release ZIP is packaged with `manifest.json` **at the top level**. After extracting it, select the extracted `cendora-v0.7.3` folder itself in Chrome's **Load unpacked** dialog.

1. Extract `cendora-v0.7.3-manifest-root.zip`.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Choose **Load unpacked**.
5. Select the extracted `cendora-v0.7.3` folder — the folder that visibly contains `manifest.json`, `popup.html`, and `service-worker.js`.

Do not select a parent folder that only contains another folder. Chrome requires the selected folder to contain `manifest.json` directly.

Chrome 116 or later is required.

## What's included

- Audius and optional Jamendo music search/playback.
- Existing Apple MusicKit player integration (requires separately configured Apple developer credentials and an eligible subscriber account).
- Osho English/Hindi catalogue browsing, discourse queue selection, previous/next playback controls, collapse/reopen discourse list, and local listening progress.
- `partner-gateway/` contains the optional Node.js partner gateway source. It is not required to load the Chrome extension.

## Osho mode

Click **Osho** in the Cendora header, choose **English** or **हिन्दी**, select a series, then select any discourse. Cendora queues every part in that series and starts the selected part immediately. After playback starts, the long discourse list collapses behind **Select another discourse**; reopen it any time to choose another part. The queue shows all parts; clicking any row jumps directly to that part. Previous, Next, and automatic advancement stay within that discourse queue.

Listening progress is saved locally in Chrome storage. A discourse receives a listened checkmark after the completion threshold defined by the extension.

## Development tests

Extension tests:

```bash
npm test
```

Partner gateway tests:

```bash
cd partner-gateway
npm test
```

## Rights note

Osho catalogue browsing uses Internet Archive metadata. Direct playback is gated and should only be enabled when you hold written authorization covering third-party streaming in your intended territories. An in-app acknowledgement is not a licence. Audius and Jamendo rights and attribution restrictions must also be followed. Commercial and subscription features require their own provider agreements and credentials.
