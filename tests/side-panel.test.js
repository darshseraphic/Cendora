import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const manifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));
const serviceWorker = await readFile(new URL("../service-worker.js", import.meta.url), "utf8");
const popupCss = await readFile(new URL("../popup.css", import.meta.url), "utf8");

test("toolbar action opens Cendora in Chrome's side panel", () => {
  assert.equal(manifest.side_panel?.default_path, "popup.html");
  assert.ok(manifest.permissions.includes("sidePanel"));
  assert.equal(manifest.action?.default_popup, undefined);
  assert.match(serviceWorker, /openPanelOnActionClick\s*:\s*true/);
  assert.match(popupCss, /html\s*\{[^}]*width:\s*100%/s);
  assert.match(popupCss, /body\s*\{[^}]*min-width:\s*0/s);
});
