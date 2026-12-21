import { searchAudius, getRandomAudiusTracks } from "./providers/audius.js";
import { searchJamendo, getRandomJamendoTracks } from "./providers/jamendo.js";
import { checkCommercialGateway, normalizeGatewayUrl, searchCommercialCatalogue } from "./providers/massiveMusic.js";
import { buildApplePlayerUrl, checkAppleGateway, normalizeAppleGatewayUrl, searchAppleCatalog } from "./providers/appleMusic.js";
import { fetchOshoCatalogue, OSHO_ARCHIVE_DETAILS_URL } from "./providers/oshoArchive.js";

const $ = (selector) => document.querySelector(selector);
const searchForm = $("#searchForm");
const searchInput = $("#searchInput");
const searchButton = $("#searchButton");
const clearSearch = $("#clearSearch");
const resultsList = $("#resultsList");
const resultsState = $("#resultsState");
const resultCount = $("#resultCount");
const themeButton = $("#themeButton");
const modeButton = $("#modeButton");
const musicIntro = $("#musicIntro");
const searchSection = $(".search-section");
const resultsSection = $("#resultsSection");
const listenEyebrow = $("#listenEyebrow");
const listenHeading = $("#listenHeading");
const queueEyebrow = $("#queueEyebrow");
const queueHeading = $("#queueHeading");
const oshoSection = $("#oshoSection");
const oshoRightsConfirm = $("#oshoRightsConfirm");
const oshoSaveRightsButton = $("#oshoSaveRightsButton");
const oshoRightsStatus = $("#oshoRightsStatus");
const oshoLanguagePanel = $("#oshoLanguagePanel");
const oshoSeriesPanel = $("#oshoSeriesPanel");
const oshoDiscoursesPanel = $("#oshoDiscoursesPanel");
const oshoSeriesList = $("#oshoSeriesList");
const oshoDiscourseList = $("#oshoDiscourseList");
const oshoToggleDiscourseListButton = $("#oshoToggleDiscourseListButton");
const oshoDiscourseListToggleLabel = $("#oshoDiscourseListToggleLabel");
const oshoCatalogueStatus = $("#oshoCatalogueStatus");
const oshoFilterInput = $("#oshoFilterInput");
const oshoRefreshButton = $("#oshoRefreshButton");
const oshoChangeLanguageButton = $("#oshoChangeLanguageButton");
const oshoBackToSeriesButton = $("#oshoBackToSeriesButton");
const playPauseButton = $("#playPauseButton");
const previousButton = $("#previousButton");
const nextButton = $("#nextButton");
const randomMusicButton = $("#randomMusicButton");
const randomMusicHint = $("#randomMusicHint");
const seekBar = $("#seekBar");
const volumeBar = $("#volumeBar");
const playerNotice = $("#playerNotice");
const queueSection = $("#queueSection");
const queueList = $("#queueList");
const queueCount = $("#queueCount");
const fieldHint = $("#fieldHint");
const jamendoClientIdInput = $("#jamendoClientId");
const saveJamendoButton = $("#saveJamendoButton");
const jamendoSettingsStatus = $("#jamendoSettingsStatus");
const commercialGatewayUrlInput = $("#commercialGatewayUrl");
const commercialGatewayTokenInput = $("#commercialGatewayToken");
const commercialCountryInput = $("#commercialCountry");
const connectCommercialButton = $("#connectCommercialButton");
const commercialGatewayStatus = $("#commercialGatewayStatus");
const appleGatewayUrlInput = $("#appleGatewayUrl");
const appleStorefrontInput = $("#appleStorefront");
const connectAppleButton = $("#connectAppleButton");
const openApplePlayerButton = $("#openApplePlayerButton");
const appleGatewayStatus = $("#appleGatewayStatus");

let searchController = null;
let searchResults = [];
let currentState = { track: null, playing: false, currentTime: 0, duration: 0, volume: 0.8 };
let seeking = false;
let themeMode = "system";
let startingQueue = false;
let jamendoClientId = "";
let commercialGatewayUrl = "";
let commercialGatewayToken = "";
let commercialCountry = "IN";
let commercialEnabled = false;
let appleGatewayUrl = "";
let appleStorefront = "in";
let appleEnabled = false;
let currentQueueState = { items: [], index: -1, status: "ready" };
let activeExperience = "music";
let oshoLanguage = "";
let oshoSeries = [];
let selectedOshoSeries = null;
let selectedOshoSeriesId = "";
let oshoListeningHistory = {};
let oshoDiscourseListCollapsed = false;
let oshoRightsConfirmed = false;
let oshoCatalogueController = null;
let startingOshoPlayback = false;
const OSHO_CATALOGUE_TTL_MS = 12 * 60 * 60 * 1000;

function setResultsMessage(message, symbol = "♫") {
  resultsList.replaceChildren();
  resultsState.hidden = false;
  resultsState.replaceChildren();
  const glyph = document.createElement("span");
  glyph.className = "empty-symbol";
  glyph.setAttribute("aria-hidden", "true");
  glyph.textContent = symbol;
  const paragraph = document.createElement("p");
  paragraph.textContent = message;
  resultsState.append(glyph, paragraph);
  resultCount.textContent = "";
}

function setPlayerNotice(message, isError = false) {
  playerNotice.textContent = message || "";
  playerNotice.hidden = !message;
  playerNotice.dataset.state = isError ? "error" : "info";
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const minutes = Math.floor(seconds / 60);
  const remaining = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remaining}`;
}

function applyTheme(mode) {
  themeMode = ["system", "light", "dark"].includes(mode) ? mode : "system";
  if (themeMode === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.dataset.theme = themeMode;
  const labels = { system: "System", light: "Light", dark: "Dark" };
  themeButton.title = `Theme: ${labels[themeMode]}. Click to change.`;
  themeButton.setAttribute("aria-label", `Theme: ${labels[themeMode]}. Click to change theme.`);
  themeButton.textContent = themeMode === "light" ? "☼" : themeMode === "dark" ? "☾" : "◐";
}

function updateTransportButtons() {
  const hasTrack = Boolean(currentState.track);
  const items = Array.isArray(currentQueueState.items) ? currentQueueState.items : [];
  let index = Number.isInteger(currentQueueState.index) ? currentQueueState.index : -1;
  // Storage change notifications can arrive just after the command response.
  // Recover the index from the current track so Next is not left disabled by
  // a stale queue snapshot.
  if (hasTrack && (index < 0 || index >= items.length) && items.length) {
    const currentId = currentState.track?.id;
    const recoveredIndex = items.findIndex((item) => item.id === currentId);
    if (recoveredIndex >= 0) index = recoveredIndex;
  }

  // Previous restarts the current song at the beginning of a queue, and
  // otherwise moves to the preceding queue item.
  previousButton.disabled = !hasTrack;
  nextButton.disabled = !hasTrack || index < 0 || index + 1 >= items.length;
}

function renderPlayer(state) {
  currentState = { ...currentState, ...(state || {}) };
  const track = currentState.track;
  const artwork = $("#artwork");
  const artworkUrl = track?.artworkUrl || "";
  if (artwork.dataset.source !== artworkUrl) {
    artwork.dataset.source = artworkUrl;
    if (artworkUrl) {
      const image = document.createElement("img");
      image.className = "current-artwork";
      image.alt = "";
      image.referrerPolicy = "no-referrer";
      image.src = artworkUrl;
      image.addEventListener("error", () => {
        if (artwork.dataset.source === artworkUrl) {
          artwork.dataset.source = "";
          const wave = document.createElement("span");
          wave.className = "artwork-wave";
          wave.setAttribute("aria-hidden", "true");
          for (let index = 0; index < 7; index += 1) wave.append(document.createElement("i"));
          artwork.replaceChildren(wave);
        }
      }, { once: true });
      artwork.replaceChildren(image);
    } else {
      const wave = document.createElement("span");
      wave.className = "artwork-wave";
      wave.setAttribute("aria-hidden", "true");
      for (let index = 0; index < 7; index += 1) wave.append(document.createElement("i"));
      artwork.replaceChildren(wave);
    }
  }
  $("#nowTitle").textContent = track ? `${track.title || "Untitled track"}${track.explicitContent ? " (Explicit)" : ""}` : "Choose something to play";
  $("#nowArtist").textContent = track?.provider === "osho"
    ? `Osho · ${track.language || "English"} · ${track.seriesTitle || "Discourses"}`
    : track
      ? `${track.artist || "Unknown artist"} · ${track.providerLabel || track.provider || "Audio"}`
      : activeExperience === "osho" ? "Choose a discourse to begin listening." : "Your next listen starts with search.";
  const licenceAnchor = $("#nowLicense");
  if (track?.provider !== "osho" && track?.licenceUrl) {
    licenceAnchor.href = track.licenceUrl;
    licenceAnchor.textContent = track.licenceLabel || "View track licence";
    licenceAnchor.hidden = false;
  } else {
    licenceAnchor.hidden = true;
  }
  const attribution = $("#nowAttribution");
  attribution.textContent = track?.provider === "osho" ? "" : (track?.copyrightNotice || (track?.creatorLicense ? `Track licence metadata: ${track.creatorLicense}` : ""));
  attribution.hidden = !attribution.textContent;

  $("#sourceLabel").textContent = track?.provider === "osho" ? "OSHO DISCOURSES" : track?.provider ? String(track.provider).toUpperCase() : "AUDIO SOURCES";
  playPauseButton.disabled = !track;
  playPauseButton.textContent = currentState.playing ? "Ⅱ" : "▶";
  playPauseButton.setAttribute("aria-label", currentState.playing ? "Pause" : "Play");
  playPauseButton.title = currentState.playing ? "Pause" : "Play";
  $("#playerStatus").textContent = currentState.playing ? "PLAYING" : track ? "PAUSED" : "READY";

  const duration = Number(currentState.duration) || 0;
  const currentTime = Number(currentState.currentTime) || 0;
  $("#currentTime").textContent = formatTime(currentTime);
  $("#duration").textContent = formatTime(duration);
  seekBar.max = String(Math.max(1, Math.floor(duration * 10)));
  if (!seeking) seekBar.value = String(Math.floor(currentTime * 10));
  seekBar.disabled = !track || !duration;
  if (Number.isFinite(currentState.volume)) volumeBar.value = String(currentState.volume);
  updateTransportButtons();
}

function isCompletedOshoDiscourse(id) {
  return Boolean(oshoListeningHistory?.[String(id)]?.completed);
}

function setOshoDiscourseListCollapsed(collapsed, persist = true) {
  oshoDiscourseListCollapsed = Boolean(collapsed);
  oshoDiscourseList.hidden = oshoDiscourseListCollapsed;
  oshoToggleDiscourseListButton.hidden = !selectedOshoSeries;
  oshoToggleDiscourseListButton.setAttribute("aria-expanded", String(!oshoDiscourseListCollapsed));
  oshoDiscourseListToggleLabel.textContent = oshoDiscourseListCollapsed
    ? "Select another discourse"
    : "Hide discourse list";
  if (persist) {
    chrome.storage.local.set({ oshoDiscourseListCollapsed }).catch((error) => {
      console.warn("Could not save the Osho discourse-list view preference:", error);
    });
  }
}

function renderQueue(state) {
  currentQueueState = state && typeof state === "object" ? state : { items: [], index: -1, status: "ready" };
  const items = Array.isArray(currentQueueState.items) ? currentQueueState.items : [];
  const index = Number.isInteger(currentQueueState.index) ? currentQueueState.index : -1;
  const oshoQueue = activeExperience === "osho" && items.length > 0 && items.every((item) => item.provider === "osho");
  const upcoming = items.slice(Math.max(0, index + 1));
  const displayed = oshoQueue ? items : upcoming;

  queueList.replaceChildren();
  queueSection.hidden = displayed.length === 0;
  queueEyebrow.textContent = oshoQueue ? "YOUR DISCOURSES" : "YOUR SESSION";
  queueHeading.textContent = oshoQueue ? "Discourse queue" : "Up next";
  queueCount.textContent = oshoQueue
    ? `${items.length} PART${items.length === 1 ? "" : "S"}`
    : upcoming.length ? `${upcoming.length} UP NEXT`
      : state?.status === "complete" ? "COMPLETE" : "NO UPCOMING TRACKS";

  updateTransportButtons();
  if (!displayed.length) return;

  if (oshoQueue) {
    items.forEach((item, itemIndex) => {
      const row = document.createElement("li");
      row.className = `queue-row osho-queue-row${itemIndex === index ? " is-current" : ""}`;
      const jump = document.createElement("button");
      jump.type = "button";
      jump.className = "queue-jump";
      jump.disabled = !oshoRightsConfirmed || startingOshoPlayback;
      jump.title = oshoRightsConfirmed ? `Play ${item.title}` : "Written streaming authorization is required before playback";
      const number = document.createElement("span");
      number.className = "queue-number";
      number.textContent = String(itemIndex + 1).padStart(2, "0");
      const copy = document.createElement("span");
      copy.className = "queue-copy";
      const title = document.createElement("span");
      title.className = "queue-title";
      title.textContent = item.title || "Untitled discourse";
      const artist = document.createElement("span");
      artist.className = "queue-artist";
      artist.textContent = itemIndex === index ? "NOW PLAYING" : item.seriesTitle || "Osho discourse";
      copy.append(title, artist);
      const mark = document.createElement("span");
      mark.className = `osho-listen-mark${isCompletedOshoDiscourse(item.id) ? " is-complete" : ""}`;
      mark.textContent = isCompletedOshoDiscourse(item.id) ? "✓" : itemIndex === index ? "▶" : "";
      mark.setAttribute("aria-label", isCompletedOshoDiscourse(item.id) ? "Listened" : itemIndex === index ? "Currently playing" : "Not yet listened");
      jump.append(number, copy, mark);
      jump.addEventListener("click", () => playOshoQueueIndex(itemIndex));
      row.append(jump);
      queueList.append(row);
    });
    return;
  }

  if (!upcoming.length) {
    const empty = document.createElement("li");
    empty.className = "queue-empty";
    empty.textContent = state?.status === "complete" ? "You've reached the end of this queue." : "No more tracks are queued.";
    queueList.append(empty);
    return;
  }

  upcoming.forEach((item, offset) => {
    const row = document.createElement("li");
    row.className = "queue-row";
    const number = document.createElement("span");
    number.className = "queue-number";
    number.textContent = String(index + offset + 2).padStart(2, "0");
    const copy = document.createElement("div");
    copy.className = "queue-copy";
    const title = document.createElement("p");
    title.className = "queue-title";
    title.textContent = item.title || "Untitled track";
    const artist = document.createElement("p");
    artist.className = "queue-artist";
    artist.textContent = `${item.creator || "Unknown artist"} · ${item.providerLabel || item.provider || "Music"}`;
    copy.append(title, artist);
    row.append(number, copy);
    queueList.append(row);
  });
}

function renderOshoRightsStatus() {
  oshoRightsConfirm.checked = oshoRightsConfirmed;
  oshoRightsStatus.textContent = oshoRightsConfirmed
    ? "Authorization attested on this browser. Cendora cannot verify the document; keep the written permission and follow its scope."
    : "Catalogue browsing is available. Playback remains locked until you confirm that written authorization is held.";
  oshoRightsStatus.dataset.state = oshoRightsConfirmed ? "info" : "warning";
  oshoSaveRightsButton.textContent = oshoRightsConfirmed ? "Remove playback authorization" : "Confirm authorization";
}

function applyExperienceView() {
  const isOsho = activeExperience === "osho";
  musicIntro.hidden = isOsho;
  searchSection.hidden = isOsho;
  resultsSection.hidden = isOsho;
  oshoSection.hidden = !isOsho;
  randomMusicButton.hidden = isOsho;
  modeButton.textContent = isOsho ? "Music" : "Osho";
  modeButton.title = isOsho ? "Return to the music player" : "Open Osho discourse library";
  modeButton.setAttribute("aria-pressed", String(isOsho));
  listenEyebrow.textContent = isOsho ? "OSHO PLAYER" : "YOUR PLAYER";
  listenHeading.textContent = "Now listening";
  $("#footerLabel").textContent = isOsho
    ? "Osho discourse library · progress stored locally"
    : "Community music · partner catalogue where licensed";
  $("#footerLink").href = isOsho ? OSHO_ARCHIVE_DETAILS_URL : "https://docs.audius.co/api/";
  $("#footerLink").textContent = isOsho ? "Internet Archive source ↗" : "Source documentation ↗";
  if (isOsho) {
    queueEyebrow.textContent = "YOUR DISCOURSES";
    queueHeading.textContent = "Discourse queue";
  } else {
    queueEyebrow.textContent = "YOUR SESSION";
    queueHeading.textContent = "Up next";
  }
  renderQueue(currentQueueState);
}

async function switchExperience(mode) {
  const nextMode = mode === "osho" ? "osho" : "music";
  if (nextMode === activeExperience) return;
  modeButton.disabled = true;
  try {
    const response = await sendPlayerCommand("CLEAR_QUEUE");
    if (response.state) renderPlayer(response.state);
    if (response.queue) renderQueue(response.queue);
  } catch (error) {
    setPlayerNotice(error?.message || "Could not stop the previous listening session.", true);
    return;
  } finally {
    modeButton.disabled = false;
  }
  activeExperience = nextMode;
  if (activeExperience === "music" && oshoCatalogueController) oshoCatalogueController.abort();
  await chrome.storage.local.set({ activeExperience });
  applyExperienceView();
  setPlayerNotice("");
  if (activeExperience === "osho") {
    if (oshoLanguage) await loadOshoLanguage(oshoLanguage);
  }
}

function renderOshoSeries() {
  oshoSeriesList.replaceChildren();
  const query = oshoFilterInput.value.trim().toLocaleLowerCase();
  const matches = oshoSeries.filter((series) => !query || series.title.toLocaleLowerCase().includes(query));
  if (!matches.length) {
    const empty = document.createElement("p");
    empty.className = "osho-empty-note";
    empty.textContent = oshoSeries.length ? "No series match your search." : "Choose a language to load discourse series.";
    oshoSeriesList.append(empty);
    return;
  }
  matches.forEach((series) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "osho-series-row";
    const copy = document.createElement("span");
    copy.className = "osho-row-copy";
    const title = document.createElement("strong");
    title.textContent = series.title;
    const detail = document.createElement("small");
    const listened = series.discourses.filter((track) => isCompletedOshoDiscourse(track.id)).length;
    detail.textContent = `${series.discourses.length} discourse${series.discourses.length === 1 ? "" : "s"} · ${listened} listened`;
    const arrow = document.createElement("span");
    arrow.className = "osho-row-arrow";
    arrow.textContent = "→";
    copy.append(title, detail);
    button.append(copy, arrow);
    button.addEventListener("click", () => selectOshoSeries(series));
    oshoSeriesList.append(button);
  });
}

function renderOshoDiscourses() {
  oshoDiscourseList.replaceChildren();
  if (!selectedOshoSeries) return;
  const query = oshoFilterInput.value.trim().toLocaleLowerCase();
  const matches = selectedOshoSeries.discourses.filter((track) => !query || track.title.toLocaleLowerCase().includes(query));
  matches.forEach((track) => {
    const row = document.createElement("div");
    row.className = "osho-discourse-row";
    const number = document.createElement("span");
    number.className = "osho-discourse-number";
    number.textContent = String(track.discourseNumber || selectedOshoSeries.discourses.indexOf(track) + 1).padStart(2, "0");
    const copy = document.createElement("span");
    copy.className = "osho-row-copy";
    const title = document.createElement("strong");
    title.textContent = track.title;
    const history = oshoListeningHistory[track.id];
    const detail = document.createElement("small");
    detail.textContent = history?.completed
      ? "Listened"
      : history?.listenedSeconds > 0 ? `In progress · ${formatTime(history.currentTime || 0)}` : "Not listened yet";
    copy.append(title, detail);
    const mark = document.createElement("span");
    mark.className = `osho-listen-mark${history?.completed ? " is-complete" : ""}`;
    mark.textContent = history?.completed ? "✓" : "";
    mark.setAttribute("aria-label", history?.completed ? "Listened" : "Not yet listened");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "osho-listen-button";
    button.textContent = oshoRightsConfirmed ? "Listen" : "Locked";
    button.disabled = !oshoRightsConfirmed || startingOshoPlayback;
    button.title = oshoRightsConfirmed ? "Play this discourse and queue the rest of the series" : "Written streaming authorization is required";
    button.addEventListener("click", () => startOshoDiscourse(track));
    row.append(number, copy, mark, button);
    oshoDiscourseList.append(row);
  });
  if (!matches.length) {
    const empty = document.createElement("p");
    empty.className = "osho-empty-note";
    empty.textContent = "No discourses match your search.";
    oshoDiscourseList.append(empty);
  }
}

function showOshoSeriesDiscourses(series, { resetList = true } = {}) {
  selectedOshoSeries = series;
  selectedOshoSeriesId = series.id;
  if (resetList) setOshoDiscourseListCollapsed(false);
  oshoSeriesPanel.hidden = true;
  oshoDiscoursesPanel.hidden = false;
  $("#oshoDiscoursesLanguage").textContent = `${series.language.toUpperCase()} SERIES`;
  $("#oshoDiscoursesHeading").textContent = series.title;
  $("#oshoDiscoursesMeta").textContent = `${series.discourses.length} PARTS`;
  oshoFilterInput.value = "";
  renderOshoDiscourses();
}

function selectOshoSeries(series) {
  showOshoSeriesDiscourses(series, { resetList: true });
  chrome.storage.local.set({ oshoSelectedSeriesId: series.id }).catch((error) => {
    console.warn("Could not save the selected Osho series:", error);
  });
}

function restoreOshoSeriesSelection() {
  const currentOshoTrackId = currentState.track?.provider === "osho" ? currentState.track.id : "";
  const queuedOshoTrackId = currentQueueState?.items?.[currentQueueState.index]?.provider === "osho"
    ? currentQueueState.items[currentQueueState.index].id
    : "";
  const trackId = currentOshoTrackId || queuedOshoTrackId;
  const series = oshoSeries.find((item) => item.id === selectedOshoSeriesId)
    || (trackId ? oshoSeries.find((item) => item.discourses.some((track) => track.id === trackId)) : null);
  if (!series) return;

  showOshoSeriesDiscourses(series, { resetList: false });
  setOshoDiscourseListCollapsed(oshoDiscourseListCollapsed, false);
  if (selectedOshoSeriesId !== series.id) {
    chrome.storage.local.set({ oshoSelectedSeriesId: series.id }).catch((error) => {
      console.warn("Could not restore the selected Osho series:", error);
    });
  }
}

async function loadOshoLanguage(language, forceRefresh = false) {
  const languageName = language === "Hindi" ? "Hindi" : "English";
  if (oshoLanguage && oshoLanguage !== languageName) {
    selectedOshoSeriesId = "";
    chrome.storage.local.set({ oshoSelectedSeriesId: "", oshoDiscourseListCollapsed: false }).catch(() => {});
    oshoDiscourseListCollapsed = false;
  }
  oshoLanguage = languageName;
  void chrome.storage.local.set({ oshoLanguage: languageName }).catch(() => {});
  selectedOshoSeries = null;
  oshoSeries = [];
  oshoLanguagePanel.hidden = true;
  oshoSeriesPanel.hidden = false;
  oshoDiscoursesPanel.hidden = true;
  $("#oshoLanguageEyebrow").textContent = `${languageName.toUpperCase()} DISCOURSES`;
  oshoFilterInput.value = "";
  oshoCatalogueStatus.textContent = `Loading the ${languageName} discourse catalogue…`;
  oshoSeriesList.replaceChildren();
  oshoRefreshButton.disabled = true;
  if (oshoCatalogueController) oshoCatalogueController.abort();
  oshoCatalogueController = new AbortController();
  const signal = oshoCatalogueController.signal;
  const cacheKey = `oshoCatalogue${languageName}`;
  let staleCache = null;
  let staleFetchedAt = 0;
  try {
    const saved = await chrome.storage.local.get([cacheKey, `${cacheKey}FetchedAt`]);
    if (signal.aborted || oshoLanguage !== languageName) return;
    const cached = saved[cacheKey];
    const fetchedAt = Number(saved[`${cacheKey}FetchedAt`]) || 0;
    if (Array.isArray(cached)) {
      staleCache = cached;
      staleFetchedAt = fetchedAt;
    }
    if (!forceRefresh && Array.isArray(cached) && Date.now() - fetchedAt < OSHO_CATALOGUE_TTL_MS) {
      oshoSeries = cached;
      renderOshoSeries();
      restoreOshoSeriesSelection();
      const discourseCount = oshoSeries.reduce((sum, series) => sum + (Array.isArray(series.discourses) ? series.discourses.length : 0), 0);
      oshoCatalogueStatus.textContent = `${oshoSeries.length} ${languageName} series · ${discourseCount} discourses · cached on this browser.`;
      return;
    }

    const catalogue = await fetchOshoCatalogue(languageName, { signal });
    if (signal.aborted || oshoLanguage !== languageName) return;
    oshoSeries = catalogue;
    try {
      await chrome.storage.local.set({ [cacheKey]: catalogue, [`${cacheKey}FetchedAt`]: Date.now() });
    } catch (storageError) {
      console.warn("Could not cache the Osho catalogue; it will be fetched again next time:", storageError);
    }
    renderOshoSeries();
    restoreOshoSeriesSelection();
    const discourseCount = oshoSeries.reduce((sum, series) => sum + series.discourses.length, 0);
    oshoCatalogueStatus.textContent = `${oshoSeries.length} ${languageName} series · ${discourseCount} discourses.`;
  } catch (error) {
    if (error?.name === "AbortError" || signal.aborted) return;
    if (staleCache) {
      oshoSeries = staleCache;
      renderOshoSeries();
      restoreOshoSeriesSelection();
      const discourseCount = oshoSeries.reduce((sum, series) => sum + (Array.isArray(series.discourses) ? series.discourses.length : 0), 0);
      const age = staleFetchedAt ? ` Last updated ${new Date(staleFetchedAt).toLocaleDateString()}.` : "";
      oshoCatalogueStatus.textContent = `Could not refresh the catalogue; showing the saved ${languageName} list (${discourseCount} discourses).${age}`;
    } else {
      oshoCatalogueStatus.textContent = error?.message || "Could not load the discourse catalogue.";
      const openArchive = document.createElement("a");
      openArchive.href = OSHO_ARCHIVE_DETAILS_URL;
      openArchive.target = "_blank";
      openArchive.rel = "noreferrer";
      openArchive.className = "osho-archive-link";
      openArchive.textContent = "Open source collection on Internet Archive ↗";
      oshoCatalogueStatus.append(document.createTextNode(" "), openArchive);
      renderOshoSeries();
    }
  } finally {
    if (!signal.aborted && oshoLanguage === languageName) oshoRefreshButton.disabled = false;
  }
}

async function startOshoDiscourse(track) {
  if (!oshoRightsConfirmed) {
    setPlayerNotice("Playback is locked until written streaming authorization from the relevant rights holder is held and confirmed.", true);
    oshoRightsConfirm.focus();
    return;
  }
  if (!selectedOshoSeries || startingOshoPlayback) return;
  const index = selectedOshoSeries.discourses.findIndex((item) => item.id === track.id);
  if (index < 0) return;
  startingOshoPlayback = true;
  renderOshoDiscourses();
  renderQueue(currentQueueState);
  setPlayerNotice(`Preparing “${track.title}” and the remaining parts of “${selectedOshoSeries.title}”…`);
  try {
    const response = await sendPlayerCommand("PLAY_QUEUE", { items: selectedOshoSeries.discourses, startIndex: index });
    if (response.state) renderPlayer(response.state);
    if (response.queue) renderQueue(response.queue);
    setOshoDiscourseListCollapsed(true);
    const nowPlaying = response.track?.title || track.title;
    setPlayerNotice(`Playing “${nowPlaying}”. The discourse list is tucked away; use “Select another discourse” to reopen it. All ${selectedOshoSeries.discourses.length} parts remain in the queue.`);
  } catch (error) {
    setPlayerNotice(error?.message || "Could not start this discourse.", true);
  } finally {
    startingOshoPlayback = false;
    renderOshoDiscourses();
    renderQueue(currentQueueState);
  }
}

async function playOshoQueueIndex(index) {
  if (!oshoRightsConfirmed || startingOshoPlayback) return;
  startingOshoPlayback = true;
  renderQueue(currentQueueState);
  try {
    const response = await sendPlayerCommand("PLAY_QUEUE_INDEX", { index });
    if (response.state) renderPlayer(response.state);
    if (response.queue) renderQueue(response.queue);
    setOshoDiscourseListCollapsed(true);
    setPlayerNotice(`Playing “${response.track?.title || "selected discourse"}” from the queue.`);
  } catch (error) {
    setPlayerNotice(error?.message || "Could not jump to that discourse.", true);
  } finally {
    startingOshoPlayback = false;
    renderQueue(currentQueueState);
  }
}

async function saveOshoRightsAttestation() {
  oshoRightsConfirmed = Boolean(oshoRightsConfirm.checked);
  await chrome.storage.local.set({
    oshoRightsConfirmed,
    oshoRightsConfirmedAt: oshoRightsConfirmed ? new Date().toISOString() : ""
  });
  renderOshoRightsStatus();
  renderOshoDiscourses();
  renderQueue(currentQueueState);
  if (!oshoRightsConfirmed && currentState.track?.provider === "osho") {
    const stopped = await sendPlayerCommand("CLEAR_QUEUE");
    if (stopped.state) renderPlayer(stopped.state);
    if (stopped.queue) renderQueue(stopped.queue);
  }
  setPlayerNotice(oshoRightsConfirmed
    ? "Authorization attestation saved. Playback is unlocked on this browser; this confirmation does not grant rights."
    : "Osho playback authorization removed. Playback stopped and listening history is kept.", !oshoRightsConfirmed);
}

async function sendPlayerCommand(command, payload = {}) {
  const response = await chrome.runtime.sendMessage({ target: "service-worker", command, payload });
  if (!response) throw new Error("The audio player did not respond. Reload the extension and try again.");
  if (response.ok === false) throw new Error(response.error || "Player command failed.");
  return response;
}

function setResultButtonsBusy(busy) {
  startingQueue = busy;
  resultsList.querySelectorAll(".result-play").forEach((button) => {
    button.disabled = busy;
    if (!busy && button.dataset.originalLabel) button.textContent = button.dataset.originalLabel;
  });
}

async function startQueueFrom(item, index, clickedButton) {
  if (startingQueue) return;
  const queue = searchResults.slice(index);
  if (!queue.length) return;

  setResultButtonsBusy(true);
  clickedButton.textContent = "Loading";
  setPlayerNotice(`Preparing “${item.title}” and ${Math.max(0, queue.length - 1)} more track${queue.length === 2 ? "" : "s"}…`);

  try {
    const response = await sendPlayerCommand("PLAY_QUEUE", { items: queue });
    // Apply the command response immediately; do not depend on asynchronous
    // storage.onChanged delivery to enable the transport buttons.
    if (response.state) renderPlayer(response.state);
    if (response.queue) renderQueue(response.queue);
    const queuedCount = Math.max(0, queue.length - 1);
    setPlayerNotice(queuedCount
      ? `Playing “${response.track?.title || item.title}”. ${queuedCount} more track${queuedCount === 1 ? "" : "s"} queued.`
      : `Playing “${response.track?.title || item.title}”.`);
  } catch (error) {
    setPlayerNotice(error?.message || "Could not start this track.", true);
  } finally {
    setResultButtonsBusy(false);
  }
}

function shuffleTracks(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

async function startRandomMusic() {
  if (startingQueue) return;

  startingQueue = true;
  randomMusicButton.disabled = true;
  randomMusicHint.textContent = "Finding tracks for your mix…";
  resultsList.querySelectorAll(".result-play").forEach((button) => { button.disabled = true; });
  setPlayerNotice("Finding a random mix from your connected music sources…");

  try {
    const tasks = [
      getRandomAudiusTracks().then((tracks) => ({ provider: "Audius", tracks }))
    ];
    if (jamendoClientId) {
      tasks.push(getRandomJamendoTracks(jamendoClientId).then((tracks) => ({ provider: "Jamendo", tracks })));
    }

    const outcomes = await Promise.allSettled(tasks);
    const candidates = [];
    const errors = [];
    for (const outcome of outcomes) {
      if (outcome.status === "fulfilled") candidates.push(...outcome.value.tracks);
      else errors.push(outcome.reason?.message || "A music source could not provide random tracks.");
    }

    const currentId = currentState.track?.id;
    const unique = new Map();
    candidates.forEach((track) => {
      if (!track?.playable || !track.id || track.id === currentId) return;
      if (!unique.has(track.id)) unique.set(track.id, track);
    });

    const queue = shuffleTracks([...unique.values()]).slice(0, 30);
    if (!queue.length) {
      throw new Error(errors.length
        ? errors.join(" ")
        : "No playable tracks were found. Try again or add a Jamendo Client ID under Music sources.");
    }

    randomMusicHint.textContent = `${queue.length} tracks shuffled · autoplay on`;
    const response = await sendPlayerCommand("PLAY_QUEUE", { items: queue });
    if (response.state) renderPlayer(response.state);
    if (response.queue) renderQueue(response.queue);
    const queuedCount = Math.max(0, queue.length - 1);
    const sourceNote = errors.length ? ` Some sources were unavailable: ${errors.join(" ")}` : "";
    setPlayerNotice(`Random mix started with “${response.track?.title || queue[0].title}”. ${queuedCount} more track${queuedCount === 1 ? "" : "s"} queued.${sourceNote}`);
  } catch (error) {
    randomMusicHint.textContent = jamendoClientId
      ? "Tap to shuffle another mix"
      : "Audius random mix · connect Jamendo for more variety";
    setPlayerNotice(error?.message || "Could not start random music.", true);
  } finally {
    startingQueue = false;
    randomMusicButton.disabled = false;
    resultsList.querySelectorAll(".result-play").forEach((button) => { button.disabled = false; });
  }
}

async function openAppleMusicQueue(item, clickedButton) {
  if (startingQueue || !appleEnabled || !appleGatewayUrl) return;
  const appleResults = searchResults.filter((track) => track.provider === "applemusic");
  const selectedIndex = appleResults.findIndex((track) => track.appleSongId === item.appleSongId);
  if (selectedIndex < 0) {
    setPlayerNotice("This Apple Music result is no longer in the current search. Search again and retry.", true);
    return;
  }
  const queue = appleResults.slice(selectedIndex, selectedIndex + 30);
  setResultButtonsBusy(true);
  clickedButton.textContent = "Opening";
  setPlayerNotice(`Opening Apple Music for “${item.title}”…`);
  try {
    if (currentState.playing) {
      const paused = await sendPlayerCommand("PAUSE");
      if (paused.state) renderPlayer(paused.state);
    }
    const playerUrl = buildApplePlayerUrl(appleGatewayUrl, queue, appleStorefront);
    await chrome.tabs.create({ url: playerUrl, active: true });
    setPlayerNotice(`Opened “${item.title}” in the Cendora Apple Music player. Sign in there with an eligible Apple Music subscription to start playback.`);
  } catch (error) {
    setPlayerNotice(error?.message || "Could not open the Cendora Apple Music player.", true);
  } finally {
    setResultButtonsBusy(false);
  }
}

function makeResultRow(item, index) {
  const row = document.createElement("article");
  row.className = "result-row";

  const icon = document.createElement("div");
  icon.className = "result-icon";
  if (item.artworkUrl) {
    const artwork = document.createElement("img");
    artwork.src = item.artworkUrl;
    artwork.alt = "";
    artwork.loading = "lazy";
    artwork.referrerPolicy = "no-referrer";
    artwork.addEventListener("error", () => artwork.remove(), { once: true });
    icon.append(artwork);
  } else {
    icon.textContent = "♫";
  }
  icon.setAttribute("aria-hidden", "true");

  const copy = document.createElement("div");
  copy.className = "result-copy";
  const title = document.createElement("p");
  title.className = "result-title";
  title.textContent = `${item.title}${item.explicitContent ? " (Explicit)" : ""}`;
  const meta = document.createElement("p");
  meta.className = "result-meta";
  const providerName = item.providerLabel || (item.provider === "audius" ? "Audius" : item.provider === "jamendo" ? "Jamendo" : item.provider === "applemusic" ? "Apple Music" : "Licensed catalogue");
  meta.textContent = `${item.creator} · ${providerName}${item.duration ? ` · ${formatTime(item.duration)}` : ""}`;
  const licence = document.createElement("p");
  licence.className = "result-license";
  if (item.licenceUrl) {
    const licenceLink = document.createElement("a");
    licenceLink.href = item.licenceUrl;
    licenceLink.target = "_blank";
    licenceLink.rel = "noreferrer";
    licenceLink.textContent = item.licenceLabel || "View track licence";
    licenceLink.className = "result-license-link";
    licence.append(licenceLink);
  } else {
    licence.textContent = item.licenceLabel || item.creatorLicense || "Licence information unavailable";
  }
  if (item.copyrightNotice) {
    const copyright = document.createElement("p");
    copyright.className = "result-copyright";
    copyright.textContent = item.copyrightNotice;
    copy.append(title, meta, licence, copyright);
  } else {
    copy.append(title, meta, licence);
  }

  const actions = document.createElement("div");
  const play = document.createElement("button");
  play.type = "button";
  play.className = "result-play";
  play.textContent = "Listen";
  play.dataset.originalLabel = "Listen";
  play.title = item.provider === "applemusic" ? "Open Apple Music and queue the Apple search results" : "Play this track and queue the results below it";
  play.addEventListener("click", () => item.provider === "applemusic"
    ? openAppleMusicQueue(item, play)
    : startQueueFrom(item, index, play));
  actions.append(play);

  if (item.permalink) {
    const open = document.createElement("a");
    open.className = "result-open";
    open.href = item.permalink;
    open.target = "_blank";
    open.rel = "noreferrer";
    open.textContent = "Details ↗";
    actions.append(open);
  } else if (item.provider === "massivemusic") {
    const details = document.createElement("span");
    details.className = "result-open result-partner-note";
    details.textContent = "Partner catalogue";
    actions.append(details);
  }
  row.append(icon, copy, actions);
  return row;
}

function updateSourceHint() {
  const connectedSources = ["Audius", ...(jamendoClientId ? ["Jamendo"] : []), ...(appleEnabled ? ["Apple Music"] : []), ...(commercialEnabled ? ["licensed catalogue"] : [])];
  fieldHint.textContent = `${connectedSources.join(" + ")} ${connectedSources.length === 1 ? "is" : "are"} ready. Audius/Jamendo play here; Apple Music opens its MusicKit player tab.`;
  jamendoSettingsStatus.textContent = jamendoClientId
    ? "Jamendo Client ID saved on this browser; its API will validate it when you search."
    : "Audius works without setup; Jamendo needs your own developer Client ID.";
  if (!startingQueue) {
    randomMusicHint.textContent = jamendoClientId
      ? "Shuffle a mix from Audius + Jamendo"
      : "Shuffle an Audius mix · connect Jamendo for more variety";
  }
}

function setCommercialStatus(message, isError = false) {
  commercialGatewayStatus.textContent = message;
  commercialGatewayStatus.dataset.state = isError ? "error" : "info";
}

async function connectCommercialGateway() {
  connectCommercialButton.disabled = true;
  commercialEnabled = false;
  setCommercialStatus("Checking partner gateway and territory…");
  try {
    const gateway = normalizeGatewayUrl(commercialGatewayUrlInput.value);
    const gatewayToken = commercialGatewayTokenInput.value.trim();
    if (!gatewayToken) throw new Error("Enter the gateway access token configured on your partner server.");

    const originPattern = `${new URL(gateway).origin}/*`;
    const granted = await chrome.permissions.request({ origins: [originPattern] });
    if (!granted) throw new Error("Cendora needs permission to contact this gateway origin.");

    await chrome.storage.local.set({
      commercialGatewayUrl: gateway,
      commercialGatewayToken: gatewayToken
    });
    commercialGatewayUrl = gateway;
    commercialGatewayToken = gatewayToken;

    const status = await checkCommercialGateway(gateway, gatewayToken);
    commercialCountry = status.country;
    commercialCountryInput.value = status.country;
    await chrome.storage.local.set({ commercialCountry: status.country });
    commercialEnabled = status.enabled;
    if (status.enabled) {
      setCommercialStatus(`Connected · IP-verified territory ${status.country} is approved. Search includes this catalogue.`);
    } else if (status.reachable) {
      setCommercialStatus(`Gateway reachable, but commercial streaming is not enabled for your IP-verified territory (${status.country}). Written rights and compliance approval are required.`);
    } else {
      setCommercialStatus(status.message || "Partner gateway is not ready.", true);
    }
    updateSourceHint();
  } catch (error) {
    commercialEnabled = false;
    setCommercialStatus(error?.message || "Could not connect to the partner gateway.", true);
    updateSourceHint();
  } finally {
    connectCommercialButton.disabled = false;
  }
}

async function restoreCommercialConnection() {
  commercialEnabled = false;
  if (!commercialGatewayUrl) {
    setCommercialStatus("Not connected. Commercial playback remains disabled until partner rights and compliance are approved.");
    return;
  }
  try {
    const originPattern = `${new URL(commercialGatewayUrl).origin}/*`;
    const granted = await chrome.permissions.contains({ origins: [originPattern] });
    if (!granted) {
      setCommercialStatus("Saved gateway, but host permission is missing. Use Connect / check access again.");
      return;
    }
    if (!commercialGatewayToken) {
      setCommercialStatus("Saved gateway. Enter its access token and reconnect.");
      return;
    }
    const status = await checkCommercialGateway(commercialGatewayUrl, commercialGatewayToken);
    commercialCountry = status.country;
    commercialCountryInput.value = status.country;
    commercialEnabled = status.enabled;
    setCommercialStatus(status.enabled
      ? `Connected · IP-verified territory ${commercialCountry} is approved.`
      : `Gateway reachable, but commercial streaming is not enabled for your IP-verified territory (${commercialCountry}) until rights and compliance are approved.`);
    updateSourceHint();
  } catch (error) {
    commercialEnabled = false;
    setCommercialStatus(error?.message || "Partner gateway could not be reached.", true);
    updateSourceHint();
  }
}

function setAppleStatus(message, isError = false) {
  appleGatewayStatus.textContent = message;
  appleGatewayStatus.dataset.state = isError ? "error" : "info";
}

async function connectAppleGateway() {
  connectAppleButton.disabled = true;
  appleEnabled = false;
  setAppleStatus("Checking Cendora gateway and Apple Music configuration…");
  try {
    const gateway = normalizeAppleGatewayUrl(appleGatewayUrlInput.value);
    const storefront = String(appleStorefrontInput.value || "IN").trim().toLowerCase();
    if (!/^[a-z]{2}$/.test(storefront)) throw new Error("Enter a two-letter Apple Music storefront, such as IN or US.");
    const originPattern = `${new URL(gateway).origin}/*`;
    const granted = await chrome.permissions.request({ origins: [originPattern] });
    if (!granted) throw new Error("Cendora needs permission to contact this Apple Music gateway.");
    const status = await checkAppleGateway(gateway);
    appleGatewayUrl = gateway;
    appleStorefront = storefront;
    appleEnabled = status.configured;
    await chrome.storage.local.set({ appleGatewayUrl, appleStorefront });
    openApplePlayerButton.disabled = !appleEnabled;
    if (status.configured) {
      setAppleStatus(`Connected · Apple Music catalogue search is ready for storefront ${storefront.toUpperCase()}. Full playback opens the MusicKit player and requires an eligible Apple Music subscription.`);
    } else {
      setAppleStatus(status.message || "Gateway reachable, but Apple Music credentials are not configured.", true);
    }
    updateSourceHint();
  } catch (error) {
    appleEnabled = false;
    openApplePlayerButton.disabled = true;
    setAppleStatus(error?.message || "Could not connect to the Apple Music gateway.", true);
    updateSourceHint();
  } finally {
    connectAppleButton.disabled = false;
  }
}

async function restoreAppleGateway() {
  appleEnabled = false;
  openApplePlayerButton.disabled = true;
  if (!appleGatewayUrl) {
    setAppleStatus("Not connected. Configure Apple Music developer credentials on your HTTPS Cendora gateway first.");
    updateSourceHint();
    return;
  }
  try {
    const originPattern = `${new URL(appleGatewayUrl).origin}/*`;
    const granted = await chrome.permissions.contains({ origins: [originPattern] });
    if (!granted) {
      setAppleStatus("Saved Apple gateway, but host permission is missing. Use Connect / check Apple Music again.");
      return;
    }
    const status = await checkAppleGateway(appleGatewayUrl);
    appleEnabled = status.configured;
    openApplePlayerButton.disabled = !appleEnabled;
    setAppleStatus(status.configured
      ? `Connected · Apple Music is ready for storefront ${appleStorefront.toUpperCase()}. Sign in in the Cendora player tab to listen.`
      : (status.message || "Apple Music credentials are not configured on this gateway."), !status.configured);
    updateSourceHint();
  } catch (error) {
    appleEnabled = false;
    setAppleStatus(error?.message || "Apple Music gateway could not be reached.", true);
    updateSourceHint();
  }
}

function openAppleMusicPlayer() {
  if (!appleEnabled || !appleGatewayUrl) return;
  const playerUrl = new URL(`${appleGatewayUrl}/apple-player`);
  playerUrl.searchParams.set("storefront", appleStorefront);
  chrome.tabs.create({ url: playerUrl.toString(), active: true }).catch((error) => {
    setAppleStatus(error?.message || "Could not open the Apple Music player.", true);
  });
}

async function runSearch(query) {
  if (searchController) searchController.abort();
  searchController = new AbortController();
  const { signal } = searchController;
  searchButton.disabled = true;
  searchButton.textContent = "Searching";
  searchResults = [];
  setResultsMessage("Searching the music catalogues…", "⌕");

  try {
    const tasks = [searchAudius(query, signal).then((tracks) => ({ provider: "audius", tracks }))];
    if (jamendoClientId) {
      tasks.push(searchJamendo(query, jamendoClientId, signal).then((tracks) => ({ provider: "jamendo", tracks })));
    }
    if (commercialEnabled && commercialGatewayUrl && commercialGatewayToken) {
      tasks.push(searchCommercialCatalogue(commercialGatewayUrl, commercialCountry, query, commercialGatewayToken, signal)
        .then((tracks) => ({ provider: "massivemusic", tracks })));
    }
    if (appleEnabled && appleGatewayUrl) {
      tasks.push(searchAppleCatalog(appleGatewayUrl, query, appleStorefront, signal)
        .then((tracks) => ({ provider: "applemusic", tracks })));
    }

    const outcomes = await Promise.allSettled(tasks);
    if (signal.aborted) return;

    const errors = [];
    const providerResults = { audius: [], jamendo: [], massivemusic: [], applemusic: [] };
    for (const outcome of outcomes) {
      if (outcome.status === "fulfilled") {
        const provider = outcome.value.provider.toLowerCase();
        providerResults[provider] = outcome.value.tracks;
      } else if (outcome.reason?.name !== "AbortError") {
        errors.push(outcome.reason?.message || "A music source failed.");
      }
    }

    // Reserve equal space for each catalogue so Audius results cannot crowd
    // Jamendo out of the side panel when both providers return a full page.
    searchResults = [
      ...providerResults.audius.slice(0, 12),
      ...providerResults.jamendo.slice(0, 12),
      ...providerResults.massivemusic.slice(0, 12),
      ...providerResults.applemusic.slice(0, 12)
    ].filter((item) => item.playable);
    resultsList.replaceChildren();
    resultsState.hidden = true;
    resultCount.textContent = `${searchResults.length} FOUND`;

    if (!searchResults.length) {
      const detail = errors.length ? errors.join(" ") : "No streamable tracks were returned. Try another artist or song.";
      setResultsMessage(detail, "—");
      return;
    }

    searchResults.forEach((item, index) => resultsList.append(makeResultRow(item, index)));
    if (errors.length) {
      setPlayerNotice(`Some sources could not be searched: ${errors.join(" ")}`, true);
    } else {
      setPlayerNotice("");
    }
  } catch (error) {
    if (error?.name === "AbortError") return;
    setResultsMessage(error?.message || "Search failed. Check your connection and try again.", "!");
  } finally {
    if (!signal.aborted) {
      searchButton.disabled = false;
      searchButton.textContent = "Search";
    }
  }
}

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const query = searchInput.value.trim();
  if (query) runSearch(query);
});
searchInput.addEventListener("input", () => { clearSearch.hidden = !searchInput.value; });
clearSearch.addEventListener("click", () => {
  searchInput.value = "";
  clearSearch.hidden = true;
  searchInput.focus();
});
themeButton.addEventListener("click", async () => {
  const next = themeMode === "system" ? "light" : themeMode === "light" ? "dark" : "system";
  applyTheme(next);
  await chrome.storage.local.set({ themeMode: next });
});
modeButton.addEventListener("click", () => {
  void switchExperience(activeExperience === "osho" ? "music" : "osho");
});
oshoSaveRightsButton.addEventListener("click", () => {
  void saveOshoRightsAttestation().catch((error) => setPlayerNotice(error?.message || "Could not save the authorization setting.", true));
});
document.querySelectorAll("[data-osho-language]").forEach((button) => {
  button.addEventListener("click", () => loadOshoLanguage(button.dataset.oshoLanguage));
});
oshoChangeLanguageButton.addEventListener("click", () => {
  selectedOshoSeries = null;
  selectedOshoSeriesId = "";
  chrome.storage.local.set({ oshoSelectedSeriesId: "", oshoDiscourseListCollapsed: false }).catch(() => {});
  setOshoDiscourseListCollapsed(false);
  oshoSeriesPanel.hidden = true;
  oshoDiscoursesPanel.hidden = true;
  oshoLanguagePanel.hidden = false;
});
oshoBackToSeriesButton.addEventListener("click", () => {
  selectedOshoSeries = null;
  selectedOshoSeriesId = "";
  chrome.storage.local.set({ oshoSelectedSeriesId: "", oshoDiscourseListCollapsed: false }).catch(() => {});
  setOshoDiscourseListCollapsed(false);
  oshoDiscoursesPanel.hidden = true;
  oshoSeriesPanel.hidden = false;
  oshoFilterInput.value = "";
  renderOshoSeries();
});
oshoToggleDiscourseListButton.addEventListener("click", () => {
  setOshoDiscourseListCollapsed(!oshoDiscourseListCollapsed);
  if (!oshoDiscourseListCollapsed) {
    oshoDiscourseList.scrollIntoView({ block: "nearest" });
  }
});
oshoFilterInput.addEventListener("input", () => {
  if (selectedOshoSeries && !oshoDiscoursesPanel.hidden) renderOshoDiscourses();
  else renderOshoSeries();
});
oshoRefreshButton.addEventListener("click", () => {
  if (oshoLanguage) void loadOshoLanguage(oshoLanguage, true);
});
saveJamendoButton.addEventListener("click", async () => {
  const clientId = jamendoClientIdInput.value.trim();
  await chrome.storage.local.set({ jamendoClientId: clientId });
  jamendoClientId = clientId;
  updateSourceHint();
  jamendoSettingsStatus.textContent = clientId ? "Jamendo Client ID saved on this browser." : "Jamendo disconnected. Audius remains available.";
});
connectCommercialButton.addEventListener("click", connectCommercialGateway);
connectAppleButton.addEventListener("click", connectAppleGateway);
openApplePlayerButton.addEventListener("click", openAppleMusicPlayer);
appleStorefrontInput.addEventListener("change", async () => {
  const value = String(appleStorefrontInput.value || "IN").trim().toLowerCase();
  if (!/^[a-z]{2}$/.test(value)) {
    setAppleStatus("Enter a two-letter storefront such as IN or US.", true);
    return;
  }
  appleStorefront = value;
  await chrome.storage.local.set({ appleStorefront });
  if (appleGatewayUrl) void restoreAppleGateway();
});
playPauseButton.addEventListener("click", async () => {
  try {
    const response = await sendPlayerCommand("TOGGLE");
    if (response.state) renderPlayer(response.state);
    setPlayerNotice("");
  } catch (error) {
    setPlayerNotice(error?.message || "Playback control failed.", true);
  }
});
previousButton.addEventListener("click", async () => {
  if (previousButton.disabled) return;
  previousButton.disabled = true;
  try {
    const response = await sendPlayerCommand("PREVIOUS");
    if (response.state) renderPlayer(response.state);
    if (response.queue) renderQueue(response.queue);
    setPlayerNotice("");
  } catch (error) {
    setPlayerNotice(error?.message || "Could not play the previous track.", true);
  } finally {
    updateTransportButtons();
  }
});
nextButton.addEventListener("click", async () => {
  if (nextButton.disabled) return;
  nextButton.disabled = true;
  try {
    const response = await sendPlayerCommand("NEXT");
    if (response.state) renderPlayer(response.state);
    if (response.queue) renderQueue(response.queue);
    setPlayerNotice("");
  } catch (error) {
    setPlayerNotice(error?.message || "Could not play the next track.", true);
  } finally {
    updateTransportButtons();
  }
});
randomMusicButton.addEventListener("click", startRandomMusic);
seekBar.addEventListener("input", () => {
  seeking = true;
  const seconds = Number(seekBar.value) / 10;
  $("#currentTime").textContent = formatTime(seconds);
});
seekBar.addEventListener("change", async () => {
  seeking = false;
  try { await sendPlayerCommand("SEEK", { time: Number(seekBar.value) / 10 }); }
  catch (error) { setPlayerNotice(error?.message || "Could not seek in this track.", true); }
});
volumeBar.addEventListener("input", () => {
  sendPlayerCommand("VOLUME", { volume: Number(volumeBar.value) }).catch(() => {});
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;
  if (changes.playerState?.newValue) renderPlayer(changes.playerState.newValue);
  if (changes.queueState?.newValue) renderQueue(changes.queueState.newValue);
  if (changes.playerError?.newValue) {
    setPlayerNotice(changes.playerError.newValue, true);
    chrome.storage.local.remove("playerError").catch(() => {});
  }
  if (changes.oshoListeningHistory?.newValue) {
    oshoListeningHistory = changes.oshoListeningHistory.newValue && typeof changes.oshoListeningHistory.newValue === "object"
      ? changes.oshoListeningHistory.newValue : {};
    renderOshoSeries();
    renderOshoDiscourses();
    renderQueue(currentQueueState);
  }
  if (changes.oshoRightsConfirmed) {
    oshoRightsConfirmed = changes.oshoRightsConfirmed.newValue === true;
    renderOshoRightsStatus();
    renderOshoDiscourses();
    renderQueue(currentQueueState);
  }
  if (changes.activeExperience?.newValue && changes.activeExperience.newValue !== activeExperience) {
    activeExperience = changes.activeExperience.newValue === "osho" ? "osho" : "music";
    applyExperienceView();
  }
  if (changes.themeMode?.newValue) applyTheme(changes.themeMode.newValue);
  if (changes.jamendoClientId) {
    jamendoClientId = String(changes.jamendoClientId.newValue || "").trim();
    jamendoClientIdInput.value = jamendoClientId;
    updateSourceHint();
  }
  if (changes.appleGatewayUrl || changes.appleStorefront) {
    appleGatewayUrl = String(changes.appleGatewayUrl?.newValue ?? appleGatewayUrl).trim();
    appleStorefront = String(changes.appleStorefront?.newValue ?? appleStorefront).trim().toLowerCase();
    appleGatewayUrlInput.value = appleGatewayUrl;
    appleStorefrontInput.value = appleStorefront.toUpperCase();
    appleEnabled = false;
    void restoreAppleGateway();
  }
  if (changes.commercialGatewayUrl || changes.commercialGatewayToken || changes.commercialCountry) {
    commercialGatewayUrl = String(changes.commercialGatewayUrl?.newValue ?? commercialGatewayUrl).trim();
    commercialGatewayToken = String(changes.commercialGatewayToken?.newValue ?? commercialGatewayToken).trim();
    commercialCountry = String(changes.commercialCountry?.newValue ?? commercialCountry).toUpperCase();
    commercialGatewayUrlInput.value = commercialGatewayUrl;
    commercialGatewayTokenInput.value = commercialGatewayToken;
    commercialCountryInput.value = commercialCountry;
    commercialEnabled = false;
    void restoreCommercialConnection();
  }
});

const stored = await chrome.storage.local.get(["themeMode", "playerState", "queueState", "playerError", "jamendoClientId", "commercialGatewayUrl", "commercialGatewayToken", "commercialCountry", "appleGatewayUrl", "appleStorefront", "activeExperience", "oshoLanguage", "oshoRightsConfirmed", "oshoListeningHistory", "oshoDiscourseListCollapsed", "oshoSelectedSeriesId"]);
jamendoClientId = String(stored.jamendoClientId || "").trim();
jamendoClientIdInput.value = jamendoClientId;
commercialGatewayUrl = String(stored.commercialGatewayUrl || "").trim();
commercialGatewayToken = String(stored.commercialGatewayToken || "").trim();
commercialCountry = String(stored.commercialCountry || "IN").trim().toUpperCase();
appleGatewayUrl = String(stored.appleGatewayUrl || "").trim();
appleStorefront = String(stored.appleStorefront || "in").trim().toLowerCase();
commercialGatewayUrlInput.value = commercialGatewayUrl;
commercialGatewayTokenInput.value = commercialGatewayToken;
commercialCountryInput.value = commercialCountry;
appleGatewayUrlInput.value = appleGatewayUrl;
appleStorefrontInput.value = appleStorefront.toUpperCase();
updateSourceHint();
applyTheme(stored.themeMode || "system");
activeExperience = stored.activeExperience === "osho" ? "osho" : "music";
oshoLanguage = stored.oshoLanguage === "Hindi" ? "Hindi" : stored.oshoLanguage === "English" ? "English" : "";
selectedOshoSeriesId = String(stored.oshoSelectedSeriesId || "");
oshoRightsConfirmed = stored.oshoRightsConfirmed === true;
oshoListeningHistory = stored.oshoListeningHistory && typeof stored.oshoListeningHistory === "object" ? stored.oshoListeningHistory : {};
oshoDiscourseListCollapsed = typeof stored.oshoDiscourseListCollapsed === "boolean"
  ? stored.oshoDiscourseListCollapsed
  : stored.playerState?.track?.provider === "osho";
setOshoDiscourseListCollapsed(oshoDiscourseListCollapsed, false);
renderOshoRightsStatus();
renderPlayer(stored.playerState || currentState);
renderQueue(stored.queueState || { items: [] });
applyExperienceView();
if (stored.playerError) setPlayerNotice(stored.playerError, true);
void restoreCommercialConnection();
void restoreAppleGateway();
if (activeExperience === "osho" && oshoLanguage) void loadOshoLanguage(oshoLanguage);
