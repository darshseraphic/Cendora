import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [html, css, js] = await Promise.all([
  readFile(new URL("../popup.html", import.meta.url), "utf8"),
  readFile(new URL("../popup.css", import.meta.url), "utf8"),
  readFile(new URL("../popup.js", import.meta.url), "utf8")
]);

test("Osho discourse list has an accessible collapse/reopen control", () => {
  assert.match(html, /id="oshoToggleDiscourseListButton"[^>]*aria-expanded="true"[^>]*aria-controls="oshoDiscourseList"/);
  assert.match(html, /id="oshoDiscourseListToggleLabel">Hide discourse list<\/span>/);
  assert.match(html, /id="oshoDiscourseListToggleIcon" class="osho-list-toggle-icon"[^>]*><svg viewBox="0 0 16 16"[^>]*><path d="m4 6 4 4 4-4"><\/path><\/svg><\/span>/);
  assert.match(css, /\.osho-list-toggle-icon\s*\{[^}]*display:\s*inline-flex;[^}]*align-items:\s*center;[^}]*justify-content:\s*center;/);
  assert.match(css, /\.osho-list-toggle\[aria-expanded="true"\] \.osho-list-toggle-icon svg\s*\{\s*transform:\s*rotate\(180deg\);/);
  assert.ok(html.indexOf("oshoToggleDiscourseListButton") < html.indexOf('id="oshoDiscourseList"'));
  assert.match(css, /\.osho-list\[hidden\]\s*\{\s*display:\s*none;/);
  assert.match(css, /\.osho-list-toggle\[hidden\]\s*\{\s*display:\s*none;/);
});

test("playing from the discourse list or queue collapses it behind Select another discourse", () => {
  assert.match(js, /function setOshoDiscourseListCollapsed\(collapsed, persist = true\)/);
  assert.match(js, /oshoDiscourseListToggleLabel\.textContent\s*=\s*oshoDiscourseListCollapsed\s*\?\s*"Select another discourse"\s*:\s*"Hide discourse list"/);
  assert.match(js, /setOshoDiscourseListCollapsed\(true\);[\s\S]{0,220}All \$\{selectedOshoSeries\.discourses\.length\} parts remain in the queue/);
  assert.match(js, /async function playOshoQueueIndex[\s\S]{0,900}setOshoDiscourseListCollapsed\(true\)/);
  assert.match(js, /oshoToggleDiscourseListButton\.addEventListener\("click"/);
});

test("selected Osho series and list view are restored after reopening the side panel", () => {
  assert.match(js, /oshoSelectedSeriesId/);
  assert.match(js, /function restoreOshoSeriesSelection\(\)/);
  assert.match(js, /restoreOshoSeriesSelection\(\);/);
  assert.match(js, /oshoDiscourseListCollapsed/);
});
