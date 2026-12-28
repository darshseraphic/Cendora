# Cendora side-panel setup

Cendora is configured to use Chrome's native extension side panel, not a toolbar popup. The extension's existing player, search, settings, and provider code remains in `popup.html`, `popup.js`, and `popup.css`; the side panel simply hosts that same interface.

## Load or refresh the extension

1. Extract this archive.
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode**.
4. If an older Cendora unpacked copy is present, remove that stale copy.
5. Click **Load unpacked** and choose the `Cendora` directory that directly contains `manifest.json`.
6. Click the Cendora toolbar icon.

For an already-loaded copy, use **Reload** on the Cendora card after replacing its files.

## Put the panel on the right

Chrome owns the side-panel position preference. Open **Chrome Settings → Appearance → Side panel → Right**. The extension can open its interface in the native side panel, but Chrome does not provide an extension API to force the browser-wide left/right position.

## Configuration verified in this package

- `manifest.json` requests the `sidePanel` permission.
- `manifest.json` declares `side_panel.default_path` as `popup.html`.
- `manifest.json` does not declare `action.default_popup`.
- `service-worker.js` enables `openPanelOnActionClick`.
- `popup.css` uses a fluid `100%` width and does not impose the old fixed popup minimum width.

Chrome 116 or later is required by this package.
