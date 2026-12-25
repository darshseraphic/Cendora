import test from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

class AudioStub {
  constructor() {
    this.paused = true;
    this.ended = false;
    this.currentTime = 0;
    this.duration = 240;
    this.volume = 0.8;
    this.muted = false;
    this.readyState = 0;
    this.error = null;
    this.listeners = new Map();
    this._src = "";
  }
  get src() { return this._src; }
  set src(value) { this._src = String(value); }
  addEventListener(name, callback) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name).add(callback);
  }
  removeEventListener(name, callback) { this.listeners.get(name)?.delete(callback); }
  emit(name) { for (const callback of this.listeners.get(name) || []) callback({ type: name }); }
  load() { this.readyState = this.src ? 1 : 0; }
  removeAttribute(name) { if (name === "src") this._src = ""; }
  pause() { this.paused = true; this.emit("pause"); }
  async play() {
    if (!this.src) throw new Error("No audio source");
    this.paused = false;
    this.ended = false;
    this.emit("play");
  }
}

function makeTrack(provider, id, streamUrl = "") {
  return {
    id: `${provider}:${id}`,
    provider,
    providerTrackId: String(id),
    title: `${provider} track ${id}`,
    creator: "Test artist",
    duration: 240,
    licenceUrl: provider === "audius" ? "https://audius.org/open-music-license.pdf" : "https://creativecommons.org/licenses/by/4.0/",
    licenceLabel: provider === "audius" ? "Audius OML" : "CC BY 4.0",
    permalink: provider === "audius" ? "https://audius.co/test/track" : "https://www.jamendo.com/track/2",
    playable: true,
    streamUrl
  };
}

test("offscreen engine starts a queue and supports next, previous, and automatic advance", async () => {
  const oldChrome = globalThis.chrome;
  const oldDocument = globalThis.document;
  const oldMedia = globalThis.HTMLMediaElement;
  const audio = new AudioStub();
  const storage = {};
  const listeners = [];

  globalThis.document = { getElementById: (id) => id === "audio" ? audio : null };
  globalThis.HTMLMediaElement = { HAVE_METADATA: 1 };
  globalThis.chrome = {
    runtime: {
      onMessage: { addListener: (callback) => listeners.push(callback) },
      async sendMessage(message) {
        if (message?.target !== "service-worker-storage") return { ok: true };
        if (message.operation === "get") {
          const keys = Array.isArray(message.keys) ? message.keys : [];
          return { ok: true, result: Object.fromEntries(keys.filter((key) => key in storage).map((key) => [key, storage[key]])) };
        }
        if (message.operation === "set") {
          Object.assign(storage, message.items || {});
          return { ok: true };
        }
        return { ok: false, error: "Unknown storage operation" };
      }
    }
  };

  try {
    const moduleUrl = `${pathToFileURL(resolve("offscreen.js")).href}?engine-test=${Date.now()}`;
    await import(moduleUrl);
    await new Promise((resolveWait) => setTimeout(resolveWait, 10));
    const listener = listeners[0];
    assert.equal(typeof listener, "function");

    async function command(name, payload = {}) {
      return new Promise((resolveResponse, rejectResponse) => {
        const keepChannelOpen = listener({
          target: "offscreen",
          type: "PLAYER_COMMAND",
          command: name,
          payload
        }, {}, (result) => resolveResponse(result));
        if (keepChannelOpen !== true) rejectResponse(new Error("Offscreen message channel did not remain open"));
      });
    }

    const queue = [
      makeTrack("audius", "101"),
      makeTrack("audius", "102"),
      makeTrack("jamendo", "202", "https://prod-1.storage.jamendo.com/?trackid=202&format=mp32")
    ];

    const started = await command("PLAY_QUEUE", { items: queue });
    assert.equal(started.ok, true);
    assert.equal(started.track.title, "audius track 101");
    assert.equal(started.state.playing, true);
    assert.equal(storage.queueState.index, 0);

    const nextAudius = await command("NEXT");
    assert.equal(nextAudius.track.title, "audius track 102");
    assert.equal(storage.queueState.index, 1);

    const previous = await command("PREVIOUS");
    assert.equal(previous.track.title, "audius track 101");
    assert.equal(storage.queueState.index, 0);

    const nextAgain = await command("NEXT");
    assert.equal(nextAgain.track.title, "audius track 102");
    const nextJamendo = await command("NEXT");
    assert.equal(nextJamendo.track.title, "jamendo track 202");
    assert.equal(storage.queueState.index, 2);

    audio.ended = true;
    audio.paused = true;
    audio.emit("ended");
    await new Promise((resolveWait) => setTimeout(resolveWait, 20));
    assert.equal(storage.queueState.index, 2);
    assert.equal(storage.playerState.track.title, "jamendo track 202");
  } finally {
    if (oldChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = oldChrome;
    if (oldDocument === undefined) delete globalThis.document;
    else globalThis.document = oldDocument;
    if (oldMedia === undefined) delete globalThis.HTMLMediaElement;
    else globalThis.HTMLMediaElement = oldMedia;
  }
});

test("Audius playback falls back to the secondary discovery endpoint and Next still advances", async () => {
  const oldChrome = globalThis.chrome;
  const oldDocument = globalThis.document;
  const oldMedia = globalThis.HTMLMediaElement;
  const audio = new AudioStub();
  const storage = {};
  const listeners = [];
  const attemptedSources = [];

  const realPlay = audio.play.bind(audio);
  audio.play = async () => {
    attemptedSources.push(audio.src);
    if (audio.src.startsWith("https://api.audius.co/")) {
      throw new Error("Primary Audius node unavailable");
    }
    return realPlay();
  };

  globalThis.document = { getElementById: (id) => id === "audio" ? audio : null };
  globalThis.HTMLMediaElement = { HAVE_METADATA: 1 };
  globalThis.chrome = {
    runtime: {
      onMessage: { addListener: (callback) => listeners.push(callback) },
      async sendMessage(message) {
        if (message?.target !== "service-worker-storage") return { ok: true };
        if (message.operation === "get") {
          const keys = Array.isArray(message.keys) ? message.keys : [];
          return { ok: true, result: Object.fromEntries(keys.filter((key) => key in storage).map((key) => [key, storage[key]])) };
        }
        if (message.operation === "set") {
          Object.assign(storage, message.items || {});
          return { ok: true };
        }
        return { ok: false, error: "Unknown storage operation" };
      }
    }
  };

  try {
    const moduleUrl = `${pathToFileURL(resolve("offscreen.js")).href}?audius-fallback-test=${Date.now()}`;
    await import(moduleUrl);
    await new Promise((resolveWait) => setTimeout(resolveWait, 10));
    const listener = listeners[0];

    async function command(name, payload = {}) {
      return new Promise((resolveResponse, rejectResponse) => {
        const keepChannelOpen = listener({ target: "offscreen", type: "PLAYER_COMMAND", command: name, payload }, {}, resolveResponse);
        if (keepChannelOpen !== true) rejectResponse(new Error("Offscreen message channel did not remain open"));
      });
    }

    const started = await command("PLAY_QUEUE", {
      items: [makeTrack("audius", "301"), makeTrack("audius", "302")]
    });
    assert.equal(started.ok, true);
    assert.match(started.track.streamUrl, /^https:\/\/discoveryprovider\.audius\.co\/v1\/tracks\/301\/stream/);

    const next = await command("NEXT");
    assert.equal(next.ok, true);
    assert.equal(next.track.title, "audius track 302");
    assert.equal(storage.queueState.index, 1);
    assert.equal(attemptedSources.filter((url) => url.startsWith("https://api.audius.co/")).length, 2);
    assert.equal(attemptedSources.filter((url) => url.startsWith("https://discoveryprovider.audius.co/")).length, 2);
  } finally {
    if (oldChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = oldChrome;
    if (oldDocument === undefined) delete globalThis.document;
    else globalThis.document = oldDocument;
    if (oldMedia === undefined) delete globalThis.HTMLMediaElement;
    else globalThis.HTMLMediaElement = oldMedia;
  }
});


test("commercial catalogue playback measures listens and reports skip versus natural-end reasons", async () => {
  const oldChrome = globalThis.chrome;
  const oldDocument = globalThis.document;
  const oldMedia = globalThis.HTMLMediaElement;
  const oldFetch = globalThis.fetch;
  const audio = new AudioStub();
  const storage = {
    commercialGatewayUrl: "https://gateway.example.test",
    commercialGatewayToken: "gateway-test-token"
  };
  const listeners = [];
  const submittedBatches = [];

  globalThis.document = { getElementById: (id) => id === "audio" ? audio : null };
  globalThis.HTMLMediaElement = { HAVE_METADATA: 1 };
  globalThis.chrome = {
    runtime: {
      onMessage: { addListener: (callback) => listeners.push(callback) },
      async sendMessage(message) {
        if (message?.target !== "service-worker-storage") return { ok: true };
        if (message.operation === "get") {
          const keys = Array.isArray(message.keys) ? message.keys : [];
          return { ok: true, result: Object.fromEntries(keys.filter((key) => key in storage).map((key) => [key, storage[key]])) };
        }
        if (message.operation === "set") {
          Object.assign(storage, message.items || {});
          return { ok: true };
        }
        return { ok: false, error: "Unknown storage operation" };
      }
    }
  };
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/music/stream-grant") {
      const body = JSON.parse(init.body || "{}");
      return new Response(JSON.stringify({
        streamUrl: `https://gateway.example.test/api/music/stream/${body.trackId}?grant=single-use-${body.trackId}`
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (url.pathname === "/api/music/log") {
      submittedBatches.push(JSON.parse(init.body || "{}"));
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error(`Unexpected test request: ${url}`);
  };

  try {
    const moduleUrl = `${pathToFileURL(resolve("offscreen.js")).href}?commercial-usage-test=${Date.now()}`;
    await import(moduleUrl);
    await new Promise((resolveWait) => setTimeout(resolveWait, 10));
    const listener = listeners[0];

    async function command(name, payload = {}) {
      return new Promise((resolveResponse, rejectResponse) => {
        const keepChannelOpen = listener({ target: "offscreen", type: "PLAYER_COMMAND", command: name, payload }, {}, resolveResponse);
        if (keepChannelOpen !== true) rejectResponse(new Error("Offscreen message channel did not remain open"));
      });
    }

    const commercialTrack = (id) => ({
      id: `massivemusic:${id}`,
      provider: "massivemusic",
      providerTrackId: String(id),
      title: `Commercial track ${id}`,
      creator: "Test label artist",
      duration: 240,
      playable: true,
      gatewayBaseUrl: "https://gateway.example.test",
      country: "IN",
      releaseId: String(9000 + id),
      formatId: "56"
    });

    const started = await command("PLAY_QUEUE", {
      items: [commercialTrack(501), commercialTrack(502), makeTrack("audius", "503")]
    });
    assert.equal(started.ok, true);
    assert.equal(started.track.streamUrl, undefined, "single-use partner stream URLs must not be returned to the popup");
    assert.equal(started.state.track.streamUrl, undefined, "partner stream URLs must not enter player state");
    assert.equal(storage.playerState.track.streamUrl, undefined, "partner stream URLs must not be persisted in extension storage");

    for (let second = 1; second <= 20; second += 1) {
      audio.currentTime = second;
      audio.emit("timeupdate");
    }
    const skipped = await command("NEXT");
    assert.equal(skipped.track.title, "Commercial track 502");
    assert.equal(skipped.track.streamUrl, undefined);
    assert.equal(storage.queueState.items[1].streamUrl, "", "commercial queue snapshots must not include stream URLs");
    // A real HTMLAudioElement resets currentTime when its src changes.
    audio.currentTime = 0;
    audio.emit("timeupdate"); // Mirror the media element resetting its time at the new source.

    for (let second = 1; second <= 60; second += 1) {
      audio.currentTime = second;
      audio.emit("timeupdate");
    }
    audio.ended = true;
    audio.paused = true;
    audio.emit("ended");

    for (let attempt = 0; attempt < 30 && submittedBatches.length < 2; attempt += 1) {
      await new Promise((resolveWait) => setTimeout(resolveWait, 10));
    }
    assert.equal(submittedBatches.length, 2);
    assert.equal(submittedBatches[0].records[0].totalTimePlayed, 20);
    assert.equal(submittedBatches[0].records[0].endReason, "userSkipped");
    assert.match(submittedBatches[0].userAgent, /^Cendora Chrome Extension\/0\.7\.2 \(/);
    assert.equal(submittedBatches[1].records[0].totalTimePlayed, 60);
    assert.equal(submittedBatches[1].records[0].endReason, "naturalEnd");
    assert.ok(submittedBatches[0].batchId);
    assert.notEqual(submittedBatches[0].batchId, submittedBatches[1].batchId);
    assert.deepEqual(storage.pendingPartnerLogs, []);
    assert.equal(storage.installationId, submittedBatches[0].userId);
  } finally {
    if (oldChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = oldChrome;
    if (oldDocument === undefined) delete globalThis.document;
    else globalThis.document = oldDocument;
    if (oldMedia === undefined) delete globalThis.HTMLMediaElement;
    else globalThis.HTMLMediaElement = oldMedia;
    if (oldFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = oldFetch;
  }
});

test("Osho playback respects its rights gate, supports direct queue jumps, and marks completed discourses locally", async () => {
  const oldChrome = globalThis.chrome;
  const oldDocument = globalThis.document;
  const oldMedia = globalThis.HTMLMediaElement;
  const audio = new AudioStub();
  const storage = { oshoRightsConfirmed: true };
  const listeners = [];

  globalThis.document = { getElementById: (id) => id === "audio" ? audio : null };
  globalThis.HTMLMediaElement = { HAVE_METADATA: 1 };
  globalThis.chrome = {
    runtime: {
      onMessage: { addListener: (callback) => listeners.push(callback) },
      async sendMessage(message) {
        if (message?.target !== "service-worker-storage") return { ok: true };
        if (message.operation === "get") {
          const keys = Array.isArray(message.keys) ? message.keys : [];
          return { ok: true, result: Object.fromEntries(keys.filter((key) => key in storage).map((key) => [key, storage[key]])) };
        }
        if (message.operation === "set") {
          Object.assign(storage, message.items || {});
          return { ok: true };
        }
        return { ok: false, error: "Unknown storage operation" };
      }
    }
  };

  try {
    const moduleUrl = `${pathToFileURL(resolve("offscreen.js")).href}?osho-progress-test=${Date.now()}`;
    await import(moduleUrl);
    await new Promise((resolveWait) => setTimeout(resolveWait, 10));
    const listener = listeners[0];

    async function command(name, payload = {}) {
      return new Promise((resolveResponse, rejectResponse) => {
        const keepChannelOpen = listener({ target: "offscreen", type: "PLAYER_COMMAND", command: name, payload }, {}, resolveResponse);
        if (keepChannelOpen !== true) rejectResponse(new Error("Offscreen message channel did not remain open"));
      });
    }

    const discourse = (number) => ({
      id: `osho:english:OSHO_WORLD/English/Test Series/OSHO-Test_${String(number).padStart(2, "0")}.mp3`,
      provider: "osho",
      providerTrackId: `OSHO_WORLD/English/Test Series/OSHO-Test_${String(number).padStart(2, "0")}.mp3`,
      archivePath: `OSHO_WORLD/English/Test Series/OSHO-Test_${String(number).padStart(2, "0")}.mp3`,
      language: "English",
      seriesTitle: "Test Series",
      title: `Discourse ${String(number).padStart(2, "0")}`,
      creator: "Osho",
      providerLabel: "Osho",
      discourseNumber: number,
      duration: 240,
      playable: true
    });
    const queue = [discourse(1), discourse(2), discourse(3)];

    const started = await command("PLAY_QUEUE", { items: queue, startIndex: 1 });
    assert.equal(started.ok, true);
    assert.equal(started.track.title, "Discourse 02");
    assert.equal(started.queue.index, 1);
    assert.match(started.track.streamUrl, /archive\.org\/download\/osho-audio-discourses-collection/);
    await new Promise((resolveWait) => setTimeout(resolveWait, 15));

    const directJump = await command("PLAY_QUEUE_INDEX", { index: 2 });
    assert.equal(directJump.ok, true);
    assert.equal(directJump.track.title, "Discourse 03");
    assert.equal(directJump.queue.index, 2);
    await new Promise((resolveWait) => setTimeout(resolveWait, 15));

    for (let second = 1; second <= 216; second += 1) {
      audio.currentTime = second;
      audio.emit("timeupdate");
    }
    audio.pause();
    await new Promise((resolveWait) => setTimeout(resolveWait, 30));
    const history = storage.oshoListeningHistory?.[queue[2].id];
    assert.ok(history, "Osho listening history is saved in extension storage");
    assert.equal(history.completed, true, "the completion mark appears after at least 90% was actually heard");
    assert.ok(history.listenedSeconds >= 216);

    const jumpBack = await command("PLAY_QUEUE_INDEX", { index: 0 });
    assert.equal(jumpBack.ok, true);
    assert.equal(jumpBack.track.title, "Discourse 01");
    assert.equal(jumpBack.queue.index, 0);
    const nextPart = await command("NEXT");
    assert.equal(nextPart.track.title, "Discourse 02");
    const previousPart = await command("PREVIOUS");
    assert.equal(previousPart.track.title, "Discourse 01");
  } finally {
    if (oldChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = oldChrome;
    if (oldDocument === undefined) delete globalThis.document;
    else globalThis.document = oldDocument;
    if (oldMedia === undefined) delete globalThis.HTMLMediaElement;
    else globalThis.HTMLMediaElement = oldMedia;
  }
});

test("Osho playback is blocked until written streaming authorization is attested", async () => {
  const oldChrome = globalThis.chrome;
  const oldDocument = globalThis.document;
  const oldMedia = globalThis.HTMLMediaElement;
  const audio = new AudioStub();
  const storage = { oshoRightsConfirmed: false };
  const listeners = [];

  globalThis.document = { getElementById: (id) => id === "audio" ? audio : null };
  globalThis.HTMLMediaElement = { HAVE_METADATA: 1 };
  globalThis.chrome = {
    runtime: {
      onMessage: { addListener: (callback) => listeners.push(callback) },
      async sendMessage(message) {
        if (message?.target !== "service-worker-storage") return { ok: true };
        if (message.operation === "get") {
          const keys = Array.isArray(message.keys) ? message.keys : [];
          return { ok: true, result: Object.fromEntries(keys.filter((key) => key in storage).map((key) => [key, storage[key]])) };
        }
        if (message.operation === "set") {
          Object.assign(storage, message.items || {});
          return { ok: true };
        }
        return { ok: false, error: "Unknown storage operation" };
      }
    }
  };

  try {
    const moduleUrl = `${pathToFileURL(resolve("offscreen.js")).href}?osho-rights-test=${Date.now()}`;
    await import(moduleUrl);
    await new Promise((resolveWait) => setTimeout(resolveWait, 10));
    const listener = listeners[0];
    const track = {
      id: "osho:english:blocked",
      provider: "osho",
      archivePath: "OSHO_WORLD/English/Test Series/OSHO-Test_01.mp3",
      providerTrackId: "OSHO_WORLD/English/Test Series/OSHO-Test_01.mp3",
      language: "English",
      seriesTitle: "Test Series",
      title: "Discourse 01"
    };
    const response = await new Promise((resolveResponse) => {
      listener({ target: "offscreen", type: "PLAYER_COMMAND", command: "PLAY_QUEUE", payload: { items: [track] } }, {}, resolveResponse);
    });
    assert.equal(response.ok, false);
    assert.match(response.error, /written streaming authorization/);
    assert.equal(audio.paused, true);
    assert.equal(audio.src, "");
  } finally {
    if (oldChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = oldChrome;
    if (oldDocument === undefined) delete globalThis.document;
    else globalThis.document = oldDocument;
    if (oldMedia === undefined) delete globalThis.HTMLMediaElement;
    else globalThis.HTMLMediaElement = oldMedia;
  }
});
