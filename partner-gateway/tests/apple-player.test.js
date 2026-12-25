import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const playerScript = await readFile(new URL("../public/apple-player.js", import.meta.url), "utf8");

class FakeElement {
  constructor(selector = "") {
    this.selector = selector;
    this.textContent = "";
    this.disabled = false;
    this.value = "0.8";
    this.dataset = {};
    this.style = {};
    this.children = [];
    this.listeners = {};
  }
  addEventListener(type, callback) { this.listeners[type] = callback; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = [...children]; }
  querySelectorAll() { return this.children; }
  querySelector(selector) {
    if (selector === ".queue-title") return this.titleNode || (this.titleNode = new FakeElement(selector));
    if (selector === ".queue-artist") return this.artistNode || (this.artistNode = new FakeElement(selector));
    return null;
  }
  setAttribute() {}
}

function makePlayerContext(search) {
  const nodes = new Map();
  const document = {
    querySelector(selector) {
      if (!nodes.has(selector)) nodes.set(selector, new FakeElement(selector));
      return nodes.get(selector);
    },
    createElement(tag) { return new FakeElement(tag); }
  };
  const calls = [];
  const listeners = new Map();
  const music = {
    player: {
      nowPlayingItem: null,
      currentPlaybackTime: 0,
      currentPlaybackDuration: 0,
      isPlaying: false,
      volume: 0.8,
      skipToPreviousItem: async () => calls.push(["previous"]),
      skipToNextItem: async () => calls.push(["next"])
    },
    addEventListener(name, callback) { listeners.set(name, callback); },
    authorize: async () => calls.push(["authorize"]),
    setQueue: async (descriptor) => calls.push(["setQueue", descriptor]),
    playLater: async (descriptor) => calls.push(["playLater", descriptor]),
    play: async () => { calls.push(["play"]); music.player.isPlaying = true; },
    pause: async () => { calls.push(["pause"]); music.player.isPlaying = false; }
  };
  const MusicKit = {
    configure: async (configuration) => { calls.push(["configure", configuration]); },
    getInstance: () => music
  };
  const window = { MusicKit, addEventListener() {} };
  const context = {
    document,
    window,
    location: { search },
    URL,
    URLSearchParams,
    fetch: async () => ({ ok: true, json: async () => ({ developerToken: "test-token" }) }),
    setInterval: () => 1,
    clearInterval() {},
    setTimeout,
    clearTimeout,
    console
  };
  return { context, nodes, calls, music };
}

test("hosted Apple Music player configures MusicKit and starts the supplied queue", async () => {
  const queueData = [
    { id: "song-1", title: "First Song", creator: "Artist One", album: "Album One", duration: 180 },
    { id: "song-2", title: "Second Song", creator: "Artist Two", album: "Album Two", duration: 200 }
  ];
  const search = `?storefront=in&queue=song-1%2Csong-2&queueData=${encodeURIComponent(JSON.stringify(queueData))}`;
  const { context, nodes, calls } = makePlayerContext(search);
  runInNewContext(playerScript, context);

  await new Promise((resolve) => setImmediate(resolve));
  const connectButton = nodes.get("#connectPlayButton");
  assert.equal(connectButton.disabled, false);
  assert.match(connectButton.textContent, /Connect Apple Music/);

  await connectButton.listeners.click();
  assert.ok(calls.some(([name]) => name === "authorize"));
  assert.equal(calls.find(([name]) => name === "setQueue")[1].song, "song-1");
  assert.equal(calls.filter(([name]) => name === "playLater").length, 1);
  assert.equal(calls.find(([name]) => name === "playLater")[1].song, "song-2");
  assert.ok(calls.some(([name]) => name === "play"));
  assert.equal(nodes.get("#queueCount").textContent, "2 TRACKS");
  assert.equal(nodes.get("#queueList").children[0].children[1].children[0].textContent, "First Song");
  assert.equal(nodes.get("#queueList").children[1].children[1].children[0].textContent, "Second Song");
});
