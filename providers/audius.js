const API_BASES = [
  "https://api.audius.co/v1",
  "https://discoveryprovider.audius.co/v1"
];

export const AUDIUS_OML_URL = "https://audius.org/open-music-license.pdf";

function isTrue(value) {
  return value === true || value === 1 || value === "1" || (typeof value === "string" && value.toLowerCase() === "true");
}

function isFalse(value) {
  return value === false || value === 0 || value === "0" || value === "false";
}

function secureUrl(value, allowedHosts = []) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return "";
    if (allowedHosts.length && !allowedHosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function requestError(response, payload) {
  if (response.status === 401 || response.status === 403) {
    return new Error("Audius denied this request. Try again later or configure an Audius API key if rate limits are being reached.");
  }
  if (response.status === 429) {
    return new Error("Audius is receiving too many requests. Wait a moment and try again.");
  }
  return new Error(payload?.error || `Audius returned HTTP ${response.status}.`);
}

async function requestAudius(path, signal) {
  let lastError = null;

  for (const base of API_BASES) {
    try {
      const url = new URL(`${base}${path}`);
      url.searchParams.set("app_name", "Cendora");
      const response = await fetch(url, {
        method: "GET",
        signal,
        headers: { Accept: "application/json" }
      });

      let payload = null;
      try {
        payload = await response.json();
      } catch {
        // Keep the HTTP status as the useful diagnostic if the response is not JSON.
      }

      if (!response.ok) throw requestError(response, payload);
      if (payload?.data == null && payload?.status !== "success") {
        throw new Error(payload?.error || "Audius returned an unexpected response.");
      }
      return payload;
    } catch (error) {
      if (error?.name === "AbortError") throw error;
      lastError = error;
    }
  }

  throw new Error(lastError?.message || "Audius is unavailable right now.");
}

/**
 * Audius exposes an `is_streamable`/`isStreamable` flag that follows the
 * creator's API-streaming setting. Do not infer permission from a missing flag:
 * only include explicitly streamable, public, available and ungated tracks.
 */
function trackIsEligible(track) {
  const streamable = track?.is_streamable ?? track?.isStreamable;
  if (!isTrue(streamable)) return false;

  const blockedFlags = [
    track?.is_stream_gated ?? track?.isStreamGated,
    track?.is_private ?? track?.isPrivate,
    track?.is_unlisted ?? track?.isUnlisted,
    track?.is_delete ?? track?.isDelete,
    track?.is_scheduled_release ?? track?.isScheduledRelease
  ];
  if (blockedFlags.some(isTrue)) return false;

  const available = track?.is_available ?? track?.isAvailable;
  if (isFalse(available)) return false;
  return Boolean(track?.id);
}

function extractTracks(payload) {
  const data = payload?.data;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.tracks)) return data.tracks;
  if (data?.track && typeof data.track === "object") return [data.track];
  if (data && typeof data === "object" && data.id) return [data];
  return [];
}

function firstText(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function creatorLicenseInfo(track) {
  const raw = track?.license;
  if (raw && typeof raw === "object") {
    const url = secureUrl(raw.url || raw.uri);
    return { label: firstText(raw.name, raw.type, raw.label), url };
  }

  const value = typeof raw === "string" ? raw.trim() : "";
  const url = secureUrl(value) || secureUrl(track?.license_url) || secureUrl(track?.licenseUrl);
  return { label: url ? "Creator-specified licence" : value, url };
}

function mapTrack(track) {
  const id = String(track.id);
  const creator = firstText(track.user?.name, track.user?.handle, track.artist_name, track.artistName, "Unknown artist");
  const creatorLicense = creatorLicenseInfo(track);
  const permalink = secureUrl(track.permalink, ["audius.co"])
    || (track.user?.handle ? `https://audius.co/${encodeURIComponent(track.user.handle)}/${encodeURIComponent(track.title || id)}` : "https://audius.co");

  return {
    id: `audius:${id}`,
    provider: "audius",
    providerTrackId: id,
    title: firstText(track.title, "Untitled track"),
    creator,
    duration: Number(track.duration) || 0,
    artworkUrl: secureUrl(track.artwork?._150x150 || track.artwork?.["150x150"] || track.artwork?._480x480 || track.artwork?.["480x480"], ["audius.co"]),
    // OML is the API streaming licence for Audius Music Players. If the
    // creator publishes an additional licence URI, retain and expose it too.
    licenceUrl: creatorLicense.url || AUDIUS_OML_URL,
    licenceLabel: creatorLicense.url ? "Creator licence · Audius OML stream" : "Audius Open Music License",
    creatorLicense: creatorLicense.label,
    copyrightNotice: firstText(track.copyright_line, track.producer_copyright_line, track.copyrightLine),
    permalink,
    playable: true,
    streamUrl: ""
  };
}

function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

export async function searchAudius(query, signal) {
  const params = new URLSearchParams({ query: String(query || "").trim(), limit: "30" });
  const payload = await requestAudius(`/tracks/search?${params.toString()}`, signal);
  return extractTracks(payload).filter(trackIsEligible).map(mapTrack);
}

/** Return a shuffled pool using Audius discovery endpoints for Random music. */
export async function getRandomAudiusTracks(signal) {
  const luckyParams = new URLSearchParams({ limit: "30" });
  const trendingParams = new URLSearchParams({ limit: "50", time: "week" });
  const [luckyResult, trendingResult] = await Promise.allSettled([
    requestAudius(`/tracks/feeling-lucky?${luckyParams.toString()}`, signal),
    requestAudius(`/tracks/trending?${trendingParams.toString()}`, signal)
  ]);

  if (signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");

  const rawTracks = [];
  const errors = [];
  if (luckyResult.status === "fulfilled") rawTracks.push(...extractTracks(luckyResult.value));
  else errors.push(luckyResult.reason?.message || "Audius random discovery failed.");
  if (trendingResult.status === "fulfilled") rawTracks.push(...extractTracks(trendingResult.value));
  else errors.push(trendingResult.reason?.message || "Audius trending discovery failed.");

  const unique = new Map();
  rawTracks.filter(trackIsEligible).forEach((track) => {
    const id = String(track.id);
    if (!unique.has(id)) unique.set(id, mapTrack(track));
  });

  if (unique.size === 0) {
    throw new Error(errors.join(" ") || "Audius did not return any tracks that are available for API streaming.");
  }
  return shuffle([...unique.values()]).slice(0, 30);
}

export function buildAudiusStreamUrls(item) {
  const trackId = String(item?.providerTrackId || "");
  if (!trackId) throw new Error("This Audius result is missing its track ID.");

  // Audius discovery nodes are independently operated. A stream can fail on
  // one node while the same track is available on another, so retain a small
  // ordered fallback list for the player rather than binding playback to one
  // hard-coded host.
  return API_BASES.map((base) => {
    const url = new URL(`${base}/tracks/${encodeURIComponent(trackId)}/stream`);
    url.searchParams.set("app_name", "Cendora");
    return url.toString();
  });
}

export function buildAudiusStreamUrl(item) {
  return buildAudiusStreamUrls(item)[0];
}

// Exports kept for deterministic tests without exposing implementation details
// to the extension UI.
export const __test = { trackIsEligible, mapTrack, extractTracks, secureUrl };
