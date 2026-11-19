const DEFAULT_TIMEOUT_MS = 12000;

export function normalizeAppleGatewayUrl(value) {
  const raw = String(value || "").trim().replace(/\/$/, "");
  if (!raw) throw new Error("Enter the HTTPS URL of your Cendora music gateway.");
  let url;
  try { url = new URL(raw); } catch { throw new Error("Enter a valid Cendora gateway URL."); }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/" || (!local && url.protocol !== "https:") || (local && !["http:", "https:"].includes(url.protocol))) {
    throw new Error("Use an origin-only HTTPS gateway URL (HTTP is allowed only for localhost development).");
  }
  return url.origin;
}

async function readJson(url, options = {}, fetchImpl = globalThis.fetch) {
  const response = await fetchImpl(url, {
    ...options,
    headers: { Accept: "application/json", ...(options.headers || {}) },
    signal: options.signal || AbortSignal.timeout(DEFAULT_TIMEOUT_MS)
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error || payload?.message || `Cendora Apple Music gateway returned HTTP ${response.status}.`);
  }
  return payload || {};
}

export async function checkAppleGateway(gatewayUrl, fetchImpl = globalThis.fetch) {
  const base = normalizeAppleGatewayUrl(gatewayUrl);
  const status = await readJson(`${base}/api/apple/status`, {}, fetchImpl);
  return {
    ...status,
    configured: Boolean(status.configured),
    playerUrl: new URL(status.playerUrl || "/apple-player", `${base}/`).toString()
  };
}

export async function searchAppleCatalog(gatewayUrl, query, storefront = "in", signal, fetchImpl = globalThis.fetch) {
  const base = normalizeAppleGatewayUrl(gatewayUrl);
  const term = String(query || "").trim();
  if (!term) return [];
  const region = String(storefront || "in").trim().toLowerCase();
  if (!/^[a-z]{2}$/.test(region)) throw new Error("Apple Music storefront must be a two-letter code, such as IN or US.");
  const url = new URL(`${base}/api/apple/search`);
  url.searchParams.set("term", term);
  url.searchParams.set("storefront", region);
  url.searchParams.set("types", "songs");
  url.searchParams.set("limit", "20");
  const payload = await readJson(url.toString(), { signal }, fetchImpl);
  return (Array.isArray(payload.tracks) ? payload.tracks : []).filter((track) => track?.playable && track.appleSongId).map((track) => ({
    ...track,
    provider: "applemusic",
    providerLabel: "Apple Music",
    id: `apple:${track.appleSongId}`
  }));
}

export function buildApplePlayerUrl(gatewayUrl, tracks, storefront = "in") {
  const base = normalizeAppleGatewayUrl(gatewayUrl);
  const queue = (Array.isArray(tracks) ? tracks : []).map((track) => {
    const id = String(track?.appleSongId || "");
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(id)) return null;
    let artworkUrl = "";
    try {
      const artwork = new URL(String(track?.artworkUrl || ""));
      if (artwork.protocol === "https:") artworkUrl = artwork.toString();
    } catch { /* artwork is optional */ }
    return {
      id,
      title: String(track?.title || "Untitled track").slice(0, 160),
      creator: String(track?.creator || "Unknown artist").slice(0, 120),
      album: String(track?.album || "").slice(0, 160),
      duration: Math.max(0, Math.floor(Number(track?.duration) || 0)),
      artworkUrl
    };
  }).filter(Boolean).slice(0, 30);
  if (!queue.length) throw new Error("There are no Apple Music tracks to send to the player.");
  const url = new URL(`${base}/apple-player`);
  const region = String(storefront || "in").toLowerCase();
  if (!/^[a-z]{2}$/.test(region)) throw new Error("Apple Music storefront must be a two-letter code, such as IN or US.");
  url.searchParams.set("storefront", region);
  url.searchParams.set("queue", queue.map((track) => track.id).join(","));
  url.searchParams.set("queueData", JSON.stringify(queue));
  return url.toString();
}
