import { buildAudiusStreamUrls } from "./providers/audius.js";

const audio = document.getElementById("audio");

// Offscreen documents only expose chrome.runtime extension APIs. Storage calls
// must be proxied through the service worker (which has chrome.storage access).
async function storageRequest(operation, payload = {}) {
  const response = await chrome.runtime.sendMessage({
    target: "service-worker-storage",
    operation,
    ...payload
  });

  if (!response?.ok) {
    throw new Error(response?.error || "Could not access extension storage.");
  }
  return response.result;
}

const storageGet = (keys) => storageRequest("get", { keys });
const storageSet = (items) => storageRequest("set", { items });
let currentTrack = null;
let queueItems = [];
let queueIndex = -1;
let queueRevision = 0;
let advancing = false;
let transitionPromise = null;
let changingTrack = false;
let lastPersistedAt = 0;
let lastPlaybackNotice = "";
let lastKnownTime = 0;
let lastKnownDuration = 0;
let commercialUsage = null;
let commercialLogFlushPromise = null;
let partnerLogMutationPromise = Promise.resolve();
audio.volume = 0.8;

function trackForUi(track) {
  if (!track) return null;
  if (track.provider !== "massivemusic") return { ...track };
  const { streamUrl, streamUrls, ...safeTrack } = track;
  return safeTrack;
}

function currentState() {
  return {
    // Do not expose single-use partner stream URLs through popup responses or
    // extension storage. The offscreen document retains the URL in memory only.
    track: trackForUi(currentTrack),
    playing: !audio.paused && !audio.ended,
    currentTime: audio.src && Number.isFinite(audio.currentTime) ? audio.currentTime : lastKnownTime,
    duration: audio.src && Number.isFinite(audio.duration) ? audio.duration : lastKnownDuration,
    volume: audio.volume,
    muted: audio.muted
  };
}

function queueSnapshot(status) {
  return {
    items: queueItems.map((item) => ({
      id: item.id,
      provider: item.provider,
      providerTrackId: item.providerTrackId,
      providerLabel: item.providerLabel || "",
      gatewayBaseUrl: item.gatewayBaseUrl || "",
      country: item.country || "",
      releaseId: item.releaseId || "",
      formatId: item.formatId || "",
      title: item.title || "Untitled track",
      creator: item.creator || "Unknown artist",
      licenceUrl: item.licenceUrl || "",
      licenceLabel: item.licenceLabel || "",
      creatorLicense: item.creatorLicense || "",
      copyrightNotice: item.copyrightNotice || "",
      permalink: item.permalink || "",
      artworkUrl: item.artworkUrl || "",
      streamUrl: item.provider === "massivemusic" ? "" : (item.streamUrl || ""),
      duration: Number(item.duration) || 0,
      explicitContent: Boolean(item.explicitContent),
      playable: Boolean(item.playable)
    })),
    index: queueIndex,
    status: status || (queueIndex >= queueItems.length ? "complete" : queueIndex >= 0 ? "playing" : "ready"),
    notice: lastPlaybackNotice
  };
}

async function restorePlaybackState() {
  const saved = await storageGet(["playerState", "queueState"]);
  const savedPlayer = saved.playerState || {};
  const savedQueue = saved.queueState || {};

  if (Array.isArray(savedQueue.items)) {
    queueItems = savedQueue.items
      .filter((item) => item?.id && ["audius", "jamendo", "massivemusic"].includes(item.provider))
      .map(normaliseQueueItem);
  }
  if (Number.isInteger(savedQueue.index)) {
    queueIndex = Math.max(-1, Math.min(savedQueue.index, queueItems.length));
  }
  currentTrack = savedPlayer.track || null;
  lastKnownTime = Number(savedPlayer.currentTime) || 0;
  lastKnownDuration = Number(savedPlayer.duration) || 0;
  if (Number.isFinite(savedPlayer.volume)) audio.volume = Math.max(0, Math.min(1, savedPlayer.volume));
  // Migrate any earlier Phase 2 state that may have stored a one-use URL.
  if (currentTrack?.provider === "massivemusic" && (currentTrack.streamUrl || currentTrack.streamUrls)) {
    currentTrack = trackForUi(currentTrack);
    await persistState(true);
  }
}

async function persistState(force = false, queueStatus) {
  const now = Date.now();
  if (!force && now - lastPersistedAt < 800) return;
  await storageSet({
    playerState: currentState(),
    queueState: queueSnapshot(queueStatus)
  });
  lastPersistedAt = now;
}

// Media events are fire-and-forget. Always consume storage bridge failures so
// a transient service-worker restart cannot create an unhandled rejection.
function persistStateSafely(force = false, queueStatus) {
  void persistState(force, queueStatus).catch((error) => {
    console.warn("Could not persist playback state:", error);
  });
}

function normaliseQueueItem(item) {
  if (!item?.id) throw new Error("A queue item is missing its track identifier.");
  const provider = String(item.provider || "");
  if (!["audius", "jamendo", "massivemusic"].includes(provider)) {
    throw new Error(`Unsupported music provider: ${provider}`);
  }
  return {
    id: String(item.id),
    provider,
    providerTrackId: String(item.providerTrackId || item.id),
    providerLabel: String(item.providerLabel || ""),
    gatewayBaseUrl: String(item.gatewayBaseUrl || ""),
    country: String(item.country || "").toUpperCase(),
    releaseId: String(item.releaseId || ""),
    formatId: String(item.formatId || ""),
    title: String(item.title || "Untitled track"),
    creator: String(item.creator || "Unknown artist"),
    licenceUrl: String(item.licenceUrl || ""),
    licenceLabel: String(item.licenceLabel || ""),
    creatorLicense: String(item.creatorLicense || ""),
    copyrightNotice: String(item.copyrightNotice || ""),
    permalink: String(item.permalink || ""),
    artworkUrl: String(item.artworkUrl || ""),
    streamUrl: String(item.streamUrl || ""),
    duration: Number(item.duration) || 0,
    explicitContent: Boolean(item.explicitContent),
    playable: Boolean(item.playable)
  };
}

async function resolveTrack(item) {
  if (item.provider === "audius") {
    const streamUrls = buildAudiusStreamUrls(item);
    return {
      ...item,
      artist: item.creator,
      providerLabel: "Audius",
      streamUrl: streamUrls[0],
      streamUrls,
      format: "Audius stream"
    };
  }

  if (item.provider === "jamendo") {
    if (!item.streamUrl) throw new Error("Jamendo did not provide a playable stream URL for this track.");
    const stream = new URL(item.streamUrl);
    const hostname = stream.hostname.toLowerCase();
    const isJamendoHost = hostname === "jamendo.com" || hostname.endsWith(".jamendo.com");
    if (stream.protocol !== "https:" || !isJamendoHost) {
      throw new Error("Jamendo returned an unexpected audio URL; playback was blocked for safety.");
    }
    return { ...item, artist: item.creator, providerLabel: "Jamendo", streamUrls: [item.streamUrl], format: "Jamendo stream" };
  }

  if (item.provider === "massivemusic") {
    if (!item.gatewayBaseUrl || !item.country || !item.releaseId || !item.formatId) {
      throw new Error("The partner catalogue item is missing its territory or stream details. Search again.");
    }
    const gateway = new URL(item.gatewayBaseUrl);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(gateway.hostname);
    if (gateway.protocol !== "https:" && !(local && gateway.protocol === "http:")) {
      throw new Error("The partner gateway is not using a secure connection. Playback was blocked.");
    }
    const saved = await storageGet(["commercialGatewayUrl", "commercialGatewayToken"]);
    const configuredGateway = String(saved.commercialGatewayUrl || "").replace(/\/$/, "");
    const gatewayToken = String(saved.commercialGatewayToken || "");
    if (configuredGateway !== item.gatewayBaseUrl || !gatewayToken) {
      throw new Error("Reconnect the authorised commercial music gateway before playing this track.");
    }
    const response = await fetch(`${item.gatewayBaseUrl}/api/music/stream-grant`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${gatewayToken}`
      },
      body: JSON.stringify({
        trackId: item.providerTrackId,
        releaseId: item.releaseId,
        formatId: item.formatId,
        country: item.country
      }),
      cache: "no-store"
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.streamUrl) {
      throw new Error(payload?.error || `The partner gateway could not authorise this stream (HTTP ${response.status}).`);
    }
    const stream = new URL(payload.streamUrl, item.gatewayBaseUrl);
    if (stream.origin !== gateway.origin || stream.protocol !== gateway.protocol
        || !stream.pathname.startsWith("/api/music/stream/")) {
      throw new Error("The partner stream URL does not match the trusted gateway. Playback was blocked.");
    }
    return { ...item, streamUrl: stream.toString(), artist: item.creator, providerLabel: "Licensed catalogue", streamUrls: [stream.toString()], format: "Partner-authorised stream" };
  }

  throw new Error("This track uses a music source that is no longer supported. Search for it again.");
}

function createUsageLogRecord(track, seconds, startTime, endReason) {
  return {
    trackId: String(track.providerTrackId),
    releaseId: String(track.releaseId),
    formatId: String(track.formatId),
    country: String(track.country).toUpperCase(),
    dateTimePlayed: new Date(startTime).toISOString(),
    totalTimePlayed: Math.max(0, Math.min(60, Math.floor(seconds))),
    endReason
  };
}

function buildPlaybackUserAgent() {
  const browser = String(globalThis.navigator?.userAgent || "Unknown browser").replace(/\s+/g, " ");
  return `Cendora Chrome Extension/0.8.0 (${browser})`.slice(0, 255);
}

function withPartnerLogLock(operation) {
  const next = partnerLogMutationPromise.then(operation, operation);
  partnerLogMutationPromise = next.catch(() => {});
  return next;
}

async function persistPartnerLogBatch(track, records) {
  if (!records.length || !track.gatewayBaseUrl) return;
  await withPartnerLogLock(async () => {
    const saved = await storageGet(["installationId", "pendingPartnerLogs"]);
    let installationId = String(saved.installationId || "");
    if (!installationId) {
      installationId = globalThis.crypto?.randomUUID?.() || `cendora-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
    const batch = {
      id: globalThis.crypto?.randomUUID?.() || `log-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      gatewayBaseUrl: track.gatewayBaseUrl,
      country: track.country,
      userId: installationId,
      records
    };
    const pending = Array.isArray(saved.pendingPartnerLogs) ? saved.pendingPartnerLogs : [];
    pending.push(batch);
    await storageSet({ installationId, pendingPartnerLogs: pending });
  });
  void flushPendingPartnerLogs();
}

async function flushPendingPartnerLogs() {
  if (commercialLogFlushPromise) return commercialLogFlushPromise;
  commercialLogFlushPromise = (async () => {
    while (true) {
      const saved = await withPartnerLogLock(() => storageGet([
        "commercialGatewayUrl", "commercialGatewayToken", "installationId", "pendingPartnerLogs"
      ]));
      const gatewayUrl = String(saved.commercialGatewayUrl || "").replace(/\/$/, "");
      const token = String(saved.commercialGatewayToken || "");
      const installationId = String(saved.installationId || "");
      const pending = Array.isArray(saved.pendingPartnerLogs) ? saved.pendingPartnerLogs : [];
      if (!gatewayUrl || !token || !installationId || !pending.length) return;

      const matchingBatches = pending.filter((batch) => batch.gatewayBaseUrl === gatewayUrl);
      if (!matchingBatches.length) return;
      const sentIds = new Set();
      let failed = false;
      for (const batch of matchingBatches) {
        try {
          const response = await fetch(`${gatewayUrl}/api/music/log?country=${encodeURIComponent(batch.country)}`, {
            method: "POST",
            headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({
              batchId: batch.id,
              country: batch.country,
              userId: installationId,
              userAgent: buildPlaybackUserAgent(),
              records: batch.records
            }),
            cache: "no-store"
          });
          const payload = await response.json().catch(() => null);
          if (!response.ok || payload?.ok === false) throw new Error(payload?.error || `Usage log returned HTTP ${response.status}.`);
          sentIds.add(batch.id);
        } catch (error) {
          console.warn("Commercial usage report remains queued:", error?.message || error);
          failed = true;
          break;
        }
      }

      if (sentIds.size) {
        await withPartnerLogLock(async () => {
          const latest = await storageGet(["pendingPartnerLogs"]);
          const latestPending = Array.isArray(latest.pendingPartnerLogs) ? latest.pendingPartnerLogs : [];
          await storageSet({ pendingPartnerLogs: latestPending.filter((batch) => !sentIds.has(batch.id)) });
        });
      }
      if (failed) return;
      // Loop again so batches appended while the request was in flight are
      // flushed too; the lock prevents an older snapshot overwriting new logs.
    }
  })().catch((error) => {
    console.warn("Could not flush commercial usage reports:", error);
  }).finally(() => {
    commercialLogFlushPromise = null;
  });
  return commercialLogFlushPromise;
}

function startCommercialUsage(track) {
  if (track?.provider !== "massivemusic") {
    commercialUsage = null;
    return;
  }
  commercialUsage = {
    track: { ...track },
    listenedSeconds: 0,
    lastMediaTime: Number(audio.currentTime) || 0,
    segmentStartMs: Date.now()
  };
  void flushPendingPartnerLogs();
}

function accumulateCommercialUsage() {
  if (!commercialUsage || audio.paused || audio.ended) return;
  const mediaTime = Number(audio.currentTime);
  if (!Number.isFinite(mediaTime)) return;
  const delta = mediaTime - commercialUsage.lastMediaTime;
  commercialUsage.lastMediaTime = mediaTime;
  // Ignore seeks and large discontinuities; only count time that the audio
  // element actually advanced during ordinary playback.
  if (delta <= 0 || delta > 5) return;
  commercialUsage.listenedSeconds += delta;
  const records = [];
  // Keep the current full segment until we know whether it is the final
  // segment; this lets its endReason reflect natural completion or a skip.
  while (commercialUsage.listenedSeconds > 60) {
    records.push(createUsageLogRecord(commercialUsage.track, 60, commercialUsage.segmentStartMs, "other"));
    commercialUsage.listenedSeconds -= 60;
    commercialUsage.segmentStartMs += 60_000;
  }
  if (records.length) void persistPartnerLogBatch(commercialUsage.track, records).catch((error) => console.warn("Could not queue commercial usage report:", error));
}

async function finalizeCommercialUsage(endReason) {
  if (!commercialUsage) return;
  const usage = commercialUsage;
  commercialUsage = null;
  const remainingSeconds = Math.floor(usage.listenedSeconds);
  if (remainingSeconds <= 0) return;
  const records = [];
  let seconds = remainingSeconds;
  let segmentStart = usage.segmentStartMs;
  while (seconds > 0) {
    const chunk = Math.min(60, seconds);
    seconds -= chunk;
    records.push(createUsageLogRecord(usage.track, chunk, segmentStart, seconds === 0 ? endReason : "other"));
    segmentStart += chunk * 1000;
  }
  await persistPartnerLogBatch(usage.track, records);
}

async function ensureCurrentSourceLoaded() {
  if (!currentTrack) throw new Error("Choose a recording before starting playback.");
  if (!currentTrack.streamUrl) {
    if (["audius", "massivemusic"].includes(currentTrack.provider)) {
      currentTrack = await resolveTrack(currentTrack);
    } else {
      throw new Error("The saved audio stream is unavailable. Search for the track again.");
    }
  }
  if (audio.src === currentTrack.streamUrl) return;

  changingTrack = true;
  if (currentTrack.provider === "massivemusic" && !currentTrack.streamUrl) currentTrack = await resolveTrack(currentTrack);
  if (currentTrack.provider === "massivemusic") audio.crossOrigin = "use-credentials";
  else audio.removeAttribute("crossorigin");
  audio.src = currentTrack.streamUrl;
  audio.load();
  try {
    if (audio.readyState < HTMLMediaElement.HAVE_METADATA) {
      await new Promise((resolve, reject) => {
        const onMetadata = () => { cleanup(); resolve(); };
        const onError = () => { cleanup(); reject(new Error("The saved audio stream could not be loaded.")); };
        const timeout = setTimeout(() => { cleanup(); reject(new Error("Timed out while reopening the saved audio stream.")); }, 12000);
        const cleanup = () => {
          clearTimeout(timeout);
          audio.removeEventListener("loadedmetadata", onMetadata);
          audio.removeEventListener("error", onError);
        };
        audio.addEventListener("loadedmetadata", onMetadata, { once: true });
        audio.addEventListener("error", onError, { once: true });
      });
    }
    if (lastKnownTime > 0 && Number.isFinite(audio.duration)) {
      audio.currentTime = Math.min(lastKnownTime, Math.max(0, audio.duration - 0.25));
    }
  } finally {
    changingTrack = false;
  }
}

async function playQueueFrom(index, revision, step = 1) {
  let lastError = null;
  const isInQueue = (candidateIndex) => candidateIndex >= 0 && candidateIndex < queueItems.length;

  for (let candidateIndex = index; isInQueue(candidateIndex); candidateIndex += step) {
    if (revision !== queueRevision) throw new Error("Playback request was replaced by a newer selection.");

    const item = queueItems[candidateIndex];
    queueIndex = candidateIndex;
    changingTrack = true;
    await persistState(true, "loading");

    try {
      const track = await resolveTrack(item);
      if (revision !== queueRevision) throw new Error("Playback request was replaced by a newer selection.");

      const streamUrls = Array.isArray(track.streamUrls) && track.streamUrls.length
        ? track.streamUrls
        : [track.streamUrl];
      let trackStarted = false;
      let trackError = null;

      // Audius discovery nodes are independent. Try the next stream endpoint
      // for the same track before skipping the user's selected queue item.
      for (const streamUrl of streamUrls) {
        if (!streamUrl) continue;
        if (revision !== queueRevision) throw new Error("Playback request was replaced by a newer selection.");

        changingTrack = true;
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        currentTrack = { ...track, streamUrl };
        if (currentTrack.provider === "massivemusic") audio.crossOrigin = "use-credentials";
        else audio.removeAttribute("crossorigin");
        audio.src = streamUrl;
        audio.load();
        lastKnownTime = 0;
        lastKnownDuration = 0;

        try {
          await audio.play();
          if (revision !== queueRevision) {
            audio.pause();
            throw new Error("Playback request was replaced by a newer selection.");
          }
          changingTrack = false;
          lastPlaybackNotice = "";
          startCommercialUsage(currentTrack);
          await persistState(true, "playing");
          trackStarted = true;
          return { ok: true, track: trackForUi(currentTrack), state: currentState(), queue: queueSnapshot("playing") };
        } catch (error) {
          if (revision !== queueRevision) throw error;
          trackError = error;
          lastError = error;
        }
      }

      if (!trackStarted) throw trackError || new Error("No playable stream URL was returned for this track.");
    } catch (error) {
      if (revision !== queueRevision) throw error;
      changingTrack = false;
      lastError = error;
      lastPlaybackNotice = `Skipped “${item.title}”: ${error?.message || "This recording could not be played."}`;
      await persistState(true, "loading");
    }
  }

  if (revision !== queueRevision) throw new Error("Playback request was replaced by a newer selection.");
  audio.pause();
  if (step > 0) {
    queueIndex = queueItems.length;
    currentTrack = null;
    await persistState(true, "complete");
  } else {
    currentTrack = null;
    lastKnownTime = 0;
    lastKnownDuration = 0;
    await persistState(true, "ready");
  }
  throw new Error(lastError?.message || "None of the queued recordings could be played. Try another search.");
}

function runQueueTransition(index, revision, step = 1, endReason = "userSkipped") {
  advancing = true;
  const operation = (async () => {
    await finalizeCommercialUsage(endReason);
    return playQueueFrom(index, revision, step);
  })();
  let trackedOperation;
  trackedOperation = operation.finally(() => {
    if (transitionPromise === trackedOperation) {
      transitionPromise = null;
      advancing = false;
    }
  });
  transitionPromise = trackedOperation;
  return trackedOperation;
}

async function startQueue(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("There are no playable recordings to queue.");
  }

  await finalizeCommercialUsage("other");
  queueRevision += 1;
  queueItems = items.map(normaliseQueueItem);
  queueIndex = -1;
  lastPlaybackNotice = "";
  transitionPromise = null;
  advancing = false;
  changingTrack = true;
  currentTrack = null;
  lastKnownTime = 0;
  lastKnownDuration = 0;
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  changingTrack = false;
  // Route initial playback through the same transition lock as Next/Previous
  // so a transport click cannot race the initial queue start.
  return runQueueTransition(0, queueRevision);
}

async function advanceQueue(endReason = "naturalEnd") {
  // An ended/error event can race with a manual Next click. Only one queue
  // transition may run at a time; the manual command waits for it below.
  if (transitionPromise || queueIndex < 0) return;
  if (queueIndex + 1 >= queueItems.length) {
    await finalizeCommercialUsage(endReason);
    await persistState(true, "complete");
    return;
  }

  try {
    await runQueueTransition(queueIndex + 1, queueRevision, 1, endReason);
  } catch (error) {
    lastPlaybackNotice = error?.message || "The queue has finished.";
    await persistState(true, "complete");
    try {
      await storageSet({ playerError: lastPlaybackNotice });
    } catch (storageError) {
      console.warn("Could not persist the queue error:", storageError);
    }
  }
}

async function handleCommand(command, payload) {
  switch (command) {
    case "PLAY_QUEUE":
      return await startQueue(payload.items);

    case "TOGGLE":
      if (!currentTrack) throw new Error("Choose a recording before starting playback.");
      if (audio.paused) {
        await ensureCurrentSourceLoaded();
        if (audio.ended) audio.currentTime = 0;
        await audio.play();
        if (currentTrack?.provider === "massivemusic" && !commercialUsage) startCommercialUsage(currentTrack);
      } else {
        audio.pause();
      }
      await persistState(true);
      return { ok: true, state: currentState() };

    case "PAUSE":
      audio.pause();
      await persistState(true);
      return { ok: true, state: currentState() };

    case "PREVIOUS":
      if (transitionPromise) await transitionPromise.catch(() => {});
      if (!currentTrack) throw new Error("Choose a recording before going to the previous track.");
      if (queueIndex > 0) {
        return await runQueueTransition(queueIndex - 1, queueRevision, -1, "userSkipped");
      }
      // At the first queue item, Previous restarts the current song.
      await ensureCurrentSourceLoaded();
      audio.currentTime = 0;
      lastKnownTime = 0;
      if (audio.paused) await audio.play();
      await persistState(true, audio.paused ? "paused" : "playing");
      return { ok: true, track: trackForUi(currentTrack), state: currentState(), queue: queueSnapshot() };

    case "NEXT":
      // If auto-advance is already resolving a track, wait for it and then
      // advance from the track that actually became current.
      if (transitionPromise) await transitionPromise.catch(() => {});
      if (queueIndex + 1 < queueItems.length) {
        return await runQueueTransition(queueIndex + 1, queueRevision, 1, "userSkipped");
      }
      throw new Error("There are no more tracks in the queue.");

    case "SEEK":
      if (Number.isFinite(payload.time) && Number.isFinite(audio.duration)) {
        audio.currentTime = Math.max(0, Math.min(audio.duration, payload.time));
      }
      await persistState(true);
      return { ok: true, state: currentState() };

    case "VOLUME":
      if (Number.isFinite(payload.volume)) audio.volume = Math.max(0, Math.min(1, payload.volume));
      await persistState(true);
      return { ok: true, state: currentState() };

    default:
      throw new Error(`Unknown player command: ${command || "(empty)"}`);
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.target !== "offscreen" || message?.type !== "PLAYER_COMMAND") return;

  handleCommand(message.command, message.payload || {})
    .then((result) => sendResponse(result))
    .catch(async (error) => {
      const messageText = error?.message || "Audio playback failed.";
      try {
        await storageSet({ playerError: messageText });
      } catch (storageError) {
        console.warn("Could not persist the playback error:", storageError);
      }
      sendResponse({ ok: false, error: messageText });
    });

  return true;
});

audio.addEventListener("play", () => persistStateSafely(true));
audio.addEventListener("pause", () => persistStateSafely(true));
audio.addEventListener("ended", () => {
  if (queueIndex + 1 < queueItems.length) void advanceQueue("naturalEnd");
  else {
    void finalizeCommercialUsage("naturalEnd");
    persistStateSafely(true, "complete");
  }
});
audio.addEventListener("loadedmetadata", () => persistStateSafely(true));
audio.addEventListener("timeupdate", () => {
  accumulateCommercialUsage();
  lastKnownTime = Number.isFinite(audio.currentTime) ? audio.currentTime : lastKnownTime;
  persistStateSafely(false);
});
audio.addEventListener("durationchange", () => {
  lastKnownDuration = Number.isFinite(audio.duration) ? audio.duration : lastKnownDuration;
  persistStateSafely(true);
});
audio.addEventListener("volumechange", () => persistStateSafely(true));
audio.addEventListener("error", () => {
  if (changingTrack || advancing || !currentTrack) return;
  void finalizeCommercialUsage("other");
  const mediaError = audio.error;
  const reason = mediaError?.code === 4
    ? "The audio format or stream URL is not supported."
    : "The audio stream could not be loaded.";
  lastPlaybackNotice = `Could not play “${currentTrack.title}”. ${reason}`;
  if (queueIndex + 1 < queueItems.length) {
    void advanceQueue("other");
  } else {
    void storageSet({ playerError: lastPlaybackNotice })
      .then(() => persistState(true, "complete"))
      .catch((error) => console.warn("Could not persist the playback error:", error));
  }
});

restorePlaybackState()
  .then(() => {
    void flushPendingPartnerLogs();
    return chrome.runtime.sendMessage({ type: "OFFSCREEN_READY" }).catch(() => {});
  })
  .catch((error) => {
    storageSet({ playerError: error?.message || "Could not restore the audio player." }).catch(() => {});
    chrome.runtime.sendMessage({ type: "OFFSCREEN_READY" }).catch(() => {});
  });
