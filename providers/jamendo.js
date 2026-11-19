const API_URL = "https://api.jamendo.com/v3.0/tracks/";
const JAMENDO_HOST = "jamendo.com";

function secureJamendoUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (!(url.hostname === JAMENDO_HOST || url.hostname.endsWith(`.${JAMENDO_HOST}`))) return "";
    url.protocol = "https:";
    return url.toString();
  } catch {
    return "";
  }
}

function normaliseCcLicence(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.hostname.toLowerCase() !== "creativecommons.org") return null;

    const path = url.pathname.toLowerCase();
    if (path.startsWith("/publicdomain/zero/")) {
      url.protocol = "https:";
      return { url: url.toString(), label: "CC0 · Public Domain" };
    }

    const match = path.match(/^\/licenses\/(by(?:-sa|-nd)?|by-nc(?:-sa|-nd)?)\/(\d+(?:\.\d+)?)\/?$/);
    if (!match) return null;

    // Phase 1 is an ad-free, non-commercial player. Exclude NC tracks rather
    // than relying on a user to infer whether a later use is commercial.
    const slug = match[1];
    if (slug.includes("nc")) return null;

    url.protocol = "https:";
    const labelSuffix = match[2];
    return { url: url.toString(), label: `CC ${slug.toUpperCase()} ${labelSuffix}` };
  } catch {
    return null;
  }
}

async function requestTracks(params, signal, clientId) {
  const normalizedClientId = String(clientId || "").trim();
  if (!normalizedClientId) return [];

  const url = new URL(API_URL);
  url.search = new URLSearchParams({
    client_id: normalizedClientId,
    format: "json",
    limit: "25",
    type: "single albumtrack",
    audioformat: "mp32",
    include: "licenses",
    // Only non-NC Creative Commons tracks are surfaced in Phase 1. Jamendo's
    // API itself is restricted to non-commercial application use unless a
    // separate commercial agreement is obtained.
    ccnc: "false",
    ...params
  }).toString();

  const response = await fetch(url, {
    method: "GET",
    signal,
    headers: { Accept: "application/json" }
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // Use HTTP status if the provider response is not JSON.
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Jamendo rejected this Client ID. Check it in Music sources.");
    }
    if (response.status === 429) {
      throw new Error("Jamendo rate limit reached. Wait a moment and search again.");
    }
    throw new Error(`Jamendo returned HTTP ${response.status}. Check your Client ID and try again.`);
  }

  if (payload?.headers?.status === "error" || (payload?.headers?.code != null && Number(payload.headers.code) !== 0)) {
    throw new Error(payload?.headers?.error_message || "Jamendo returned an API error.");
  }

  const results = Array.isArray(payload?.results) ? payload.results : [];
  return results.map((track) => {
    const streamUrl = secureJamendoUrl(track.audio);
    const trackId = String(track.id || "");
    const licence = normaliseCcLicence(track.license_ccurl || track.license?.ccurl || track.license?.url);
    if (!trackId || !streamUrl || !licence) return null;

    const creator = String(track.artist_name || "Unknown artist").trim();
    return {
      id: `jamendo:${trackId}`,
      provider: "jamendo",
      providerTrackId: trackId,
      title: String(track.name || "Untitled track").trim(),
      creator,
      duration: Number(track.duration) || 0,
      artworkUrl: secureJamendoUrl(track.album_image || track.image),
      licenceUrl: licence.url,
      licenceLabel: licence.label,
      creatorLicense: licence.label,
      copyrightNotice: `Music by ${creator} on Jamendo`,
      permalink: secureJamendoUrl(track.shareurl || track.shorturl) || `https://www.jamendo.com/track/${encodeURIComponent(trackId)}`,
      playable: true,
      streamUrl
    };
  }).filter(Boolean);
}

export async function searchJamendo(query, clientId, signal) {
  return requestTracks({ search: String(query || "").trim() }, signal, clientId);
}

/**
 * Jamendo's tracks endpoint has offset pagination, not a random-order mode.
 * Pick a different page, then shuffle only licence-compatible stream results.
 */
export async function getRandomJamendoTracks(clientId, signal) {
  if (!String(clientId || "").trim()) return [];
  const offset = Math.floor(Math.random() * 4000);
  const tracks = await requestTracks({
    limit: "50",
    order: "popularity_week_desc",
    offset: String(offset)
  }, signal, clientId);

  for (let index = tracks.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [tracks[index], tracks[swapIndex]] = [tracks[swapIndex], tracks[index]];
  }
  return tracks.slice(0, 25);
}

export const __test = { secureJamendoUrl, normaliseCcLicence };
