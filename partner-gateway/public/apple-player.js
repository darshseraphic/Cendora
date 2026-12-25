(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const statusNode = $("#playerStatus");
  const connectButton = $("#connectPlayButton");
  const queueList = $("#queueList");
  const queueCount = $("#queueCount");
  const requestedStorefront = (new URLSearchParams(location.search).get("storefront") || "in").toLowerCase();
  const storefront = /^[a-z]{2}$/.test(requestedStorefront) ? requestedStorefront : "in";
  const queueIds = (new URLSearchParams(location.search).get("queue") || "")
    .split(",").map((value) => value.trim()).filter((value) => /^[A-Za-z0-9._-]{1,100}$/.test(value)).slice(0, 30);
  let queueItems = [];
  try {
    const supplied = JSON.parse(new URLSearchParams(location.search).get("queueData") || "[]");
    if (Array.isArray(supplied)) {
      queueItems = supplied.filter((item) => item && queueIds.includes(String(item.id)))
        .slice(0, 30).map((item) => ({
          id: String(item.id),
          title: String(item.title || "Untitled track").slice(0, 160),
          creator: String(item.creator || "Unknown artist").slice(0, 120),
          album: String(item.album || "").slice(0, 160),
          duration: Math.max(0, Number(item.duration) || 0),
          artworkUrl: (() => { try { const url = new URL(String(item.artworkUrl || "")); return url.protocol === "https:" ? url.toString() : ""; } catch { return ""; } })()
        }));
    }
  } catch { queueItems = []; }
  if (!queueItems.length) queueItems = queueIds.map((id) => ({ id, title: `Apple Music track ${id}`, creator: "Apple Music" }));
  else queueItems = queueIds.map((id) => queueItems.find((item) => item.id === id) || ({ id, title: `Apple Music track ${id}`, creator: "Apple Music" }));

  let music = null;
  let initializePromise = null;
  let lastDuration = 0;

  function setStatus(message, error = false) {
    statusNode.textContent = message;
    statusNode.dataset.state = error ? "error" : "info";
  }

  function formatTime(value) {
    const seconds = Number(value);
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  }

  function setControlDisabled(disabled) {
    [$("#previousButton"), $("#playButton"), $("#pauseButton"), $("#nextButton")]
      .forEach((button) => { button.disabled = disabled; });
    $("#volume").disabled = disabled;
  }

  function showQueue() {
    queueList.replaceChildren();
    queueCount.textContent = `${queueIds.length} TRACK${queueIds.length === 1 ? "" : "S"}`;
    if (!queueIds.length) {
      const empty = document.createElement("li");
      empty.className = "queue-empty";
      empty.textContent = "No queue was supplied. Return to Cendora and choose an Apple Music result.";
      queueList.append(empty);
      return;
    }
    queueItems.forEach((item, index) => {
      const row = document.createElement("li");
      const number = document.createElement("span");
      number.className = "queue-number";
      number.textContent = String(index + 1).padStart(2, "0");
      const copy = document.createElement("div");
      copy.className = "queue-copy";
      const title = document.createElement("p");
      title.className = "queue-title";
      title.textContent = item.title;
      const artist = document.createElement("p");
      artist.className = "queue-artist";
      artist.textContent = [item.creator, item.album].filter(Boolean).join(" · ");
      copy.append(title, artist);
      row.append(number, copy);
      queueList.append(row);
    });
  }

  function syncPlayer() {
    if (!music?.player) return;
    const item = music.player.nowPlayingItem;
    const attributes = item?.attributes || item || {};
    if (attributes.name) $("#nowPlayingHeading").textContent = attributes.name;
    if (attributes.artistName) $("#artistName").textContent = attributes.artistName;
    if (attributes.albumName) $("#albumName").textContent = attributes.albumName;
    const artworkUrl = attributes.artwork?.url;
    const artwork = $("#artwork");
    if (artworkUrl) {
      const image = document.createElement("img");
      image.alt = "";
      image.src = artworkUrl.replace("{w}", "300").replace("{h}", "300");
      image.referrerPolicy = "no-referrer";
      artwork.replaceChildren(image);
    }
    const currentId = String(attributes.playParams?.id || item?.id || "");
    const fallbackItem = queueItems.find((entry) => entry.id === currentId);
    const currentTime = Number(music.player.currentPlaybackTime) || 0;
    const duration = Number(music.player.currentPlaybackDuration)
      || Number(attributes.durationInMillis) / 1000
      || Number(fallbackItem?.duration)
      || lastDuration;
    if (duration > 0) lastDuration = duration;
    $("#currentTime").textContent = formatTime(currentTime);
    $("#duration").textContent = formatTime(duration);
    $("#progressFill").style.width = duration > 0 ? `${Math.min(100, Math.max(0, currentTime / duration * 100))}%` : "0%";
    queueList.querySelectorAll("li").forEach((row, index) => {
      row.dataset.current = queueIds[index] === currentId ? "true" : "false";
      if (queueIds[index] === currentId) {
        if (attributes.name) row.querySelector(".queue-title").textContent = attributes.name;
        if (attributes.artistName) row.querySelector(".queue-artist").textContent = [attributes.artistName, attributes.albumName || ""].filter(Boolean).join(" · ");
      }
    });
    const isPlaying = music.player.isPlaying;
    setStatus(isPlaying ? "Apple Music is playing in this Cendora tab." : "Apple Music is connected. Use the playback controls to continue.");
  }

  async function waitForMusicKit() {
    if (window.MusicKit) return window.MusicKit;
    await new Promise((resolve, reject) => {
      let poll = null;
      const timeout = setTimeout(() => {
        if (poll) clearInterval(poll);
        reject(new Error("Apple MusicKit could not be loaded. Check network access and refresh this page."));
      }, 15000);
      poll = setInterval(() => {
        if (window.MusicKit) {
          clearInterval(poll);
          clearTimeout(timeout);
          resolve();
        }
      }, 100);
    });
    return window.MusicKit;
  }

  async function initializeMusicKit() {
    if (music) return music;
    if (initializePromise) return initializePromise;
    initializePromise = (async () => {
      const MusicKit = await waitForMusicKit();
      const tokenResponse = await fetch("/api/apple/developer-token", { cache: "no-store", credentials: "same-origin" });
      const tokenPayload = await tokenResponse.json().catch(() => null);
      if (!tokenResponse.ok || !tokenPayload?.developerToken) {
        throw new Error(tokenPayload?.error || "Cendora could not obtain an Apple Music developer token.");
      }
      await MusicKit.configure({
        developerToken: tokenPayload.developerToken,
        app: { name: "Cendora", build: "0.7.2" },
        declarativeMarkup: true,
        storefrontId: storefront
      });
      music = MusicKit.getInstance();
      music.addEventListener("nowPlayingItemDidChange", syncPlayer);
      music.addEventListener("playbackStateDidChange", syncPlayer);
      music.addEventListener("playbackTimeDidChange", syncPlayer);
      setControlDisabled(false);
      return music;
    })();
    try {
      return await initializePromise;
    } catch (error) {
      initializePromise = null;
      throw error;
    }
  }

  async function connectAndPlay() {
    connectButton.disabled = true;
    connectButton.textContent = "Connecting…";
    try {
      const instance = await initializeMusicKit();
      await instance.authorize();
      if (!queueIds.length) {
        setStatus("Apple Music is connected. Return to Cendora, search for a song and choose Listen.");
        connectButton.textContent = "Connected";
        return;
      }
      setStatus("Loading your Apple Music queue…");
      await instance.setQueue({ song: queueIds[0] });
      for (const id of queueIds.slice(1)) {
        await instance.playLater({ song: id });
      }
      try {
        await instance.play();
        connectButton.textContent = "Connected";
        setStatus("Apple Music is playing your Cendora queue.");
      } catch (playError) {
        connectButton.textContent = "Queue ready · tap Play";
        setStatus("Your queue is ready. Tap the Play control to start playback. " + (playError?.message || ""), false);
      }
      syncPlayer();
    } catch (error) {
      setStatus(error?.message || "Apple Music could not connect or start playback.", true);
      connectButton.textContent = "Try again";
      connectButton.disabled = false;
    }
  }

  connectButton.addEventListener("click", connectAndPlay);
  $("#previousButton").addEventListener("click", async () => {
    try { await music?.player.skipToPreviousItem(); syncPlayer(); }
    catch (error) { setStatus(error?.message || "There is no previous Apple Music item.", true); }
  });
  $("#nextButton").addEventListener("click", async () => {
    try { await music?.player.skipToNextItem(); syncPlayer(); }
    catch (error) { setStatus(error?.message || "There is no next Apple Music item.", true); }
  });
  $("#playButton").addEventListener("click", async () => {
    try { await music?.play(); syncPlayer(); }
    catch (error) { setStatus(error?.message || "Apple Music could not resume playback.", true); }
  });
  $("#pauseButton").addEventListener("click", async () => {
    try { await music?.pause(); syncPlayer(); }
    catch (error) { setStatus(error?.message || "Apple Music could not pause playback.", true); }
  });
  $("#volume").addEventListener("input", (event) => {
    if (music?.player) music.player.volume = Math.max(0, Math.min(1, Number(event.target.value)));
  });

  showQueue();
  setControlDisabled(true);
  const progressTimer = setInterval(syncPlayer, 1000);
  window.addEventListener("pagehide", () => clearInterval(progressTimer), { once: true });
  initializeMusicKit().then(() => {
    connectButton.disabled = false;
    connectButton.textContent = queueIds.length ? "Connect Apple Music & play queue" : "Connect Apple Music";
    setStatus(queueIds.length
      ? `${queueIds.length} Apple Music track${queueIds.length === 1 ? "" : "s"} ready. Connect an eligible subscription to play.`
      : "Apple MusicKit is ready. Connect your Apple Music account to begin.");
  }).catch((error) => {
    connectButton.disabled = false;
    connectButton.textContent = "Retry connection";
    setStatus(error.message, true);
  });
})();
