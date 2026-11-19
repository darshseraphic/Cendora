const MAX_RESULTS = 15;

export function normalizeGatewayUrl(value) {
  let url;
  try {
    url = new URL(String(value || "").trim());
  } catch {
    throw new Error("Enter a valid partner gateway URL.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new Error("Use HTTPS for a deployed gateway. HTTP is allowed only for localhost development.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("The gateway URL must not contain credentials, query parameters or a fragment.");
  }
  return url.toString().replace(/\/$/, "");
}

export function normalizeCountryCode(value) {
  const country = String(value || "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) {
    throw new Error("Enter a two-letter ISO country code, such as IN.");
  }
  return country;
}

async function getJson(url, signal, token) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${String(token)}`;
  const response = await fetch(url, {
    method: "GET",
    signal,
    headers,
    cache: "no-store"
  });
  let payload = null;
  try { payload = await response.json(); } catch { /* preserve HTTP status */ }
  if (!response.ok) {
    const detail = payload?.error || payload?.message;
    throw new Error(detail || `Commercial music gateway returned HTTP ${response.status}.`);
  }
  return payload;
}

export async function checkCommercialGateway(gatewayValue, gatewayToken, signal) {
  const gateway = normalizeGatewayUrl(gatewayValue);
  if (!String(gatewayToken || "").trim()) throw new Error("Enter the partner gateway access token.");
  const status = await getJson(`${gateway}/api/music/status`, signal, gatewayToken);
  const countries = Array.isArray(status?.countries) ? status.countries.map((item) => String(item).toUpperCase()) : [];
  const country = normalizeCountryCode(status?.country);
  return {
    gateway,
    country,
    reachable: true,
    enabled: Boolean(status?.commercialStreamingEnabled && countries.includes(country)),
    partnerApproved: Boolean(status?.partnerApproved),
    commercialStreamingEnabled: Boolean(status?.commercialStreamingEnabled),
    countries,
    message: String(status?.message || "Partner gateway responded.")
  };
}

function safeArtworkUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || !["7static.com", "7digital.com"].some((domain) => host === domain || host.endsWith(`.${domain}`))) return "";
    return url.toString();
  } catch {
    return "";
  }
}

export async function searchCommercialCatalogue(gatewayValue, countryValue, query, gatewayToken, signal) {
  const gateway = normalizeGatewayUrl(gatewayValue);
  const country = normalizeCountryCode(countryValue);
  const search = String(query || "").trim();
  if (!search) return [];

  const url = new URL(`${gateway}/api/music/search`);
  url.searchParams.set("q", search);
  url.searchParams.set("country", country);
  const response = await fetch(url, {
    method: "GET",
    signal,
    headers: { Accept: "application/json", Authorization: `Bearer ${String(gatewayToken || "")}` },
    cache: "no-store"
  });
  let payload = null;
  try { payload = await response.json(); } catch { /* handled below */ }
  if (!response.ok) {
    throw new Error(payload?.error || `Commercial catalogue returned HTTP ${response.status}.`);
  }
  const results = Array.isArray(payload?.results) ? payload.results : [];

  return results.slice(0, MAX_RESULTS).map((track) => {
    const trackId = String(track.id || "");
    const releaseId = String(track.releaseId || track.release?.id || "");
    const formatId = String(track.formatId || "");
    if (!/^\d+$/.test(trackId) || !/^\d+$/.test(releaseId) || !/^\d+$/.test(formatId)) return null;
    const creator = String(track.artist?.name || track.artistName || "Unknown artist");
    const licensor = String(track.licensor?.name || track.licensorName || "");
    const label = String(track.label?.name || track.labelName || "");
    return {
      id: `massivemusic:${trackId}`,
      provider: "massivemusic",
      providerTrackId: trackId,
      title: String(track.title || "Untitled track"),
      creator,
      duration: Number(track.duration) || 0,
      explicitContent: Boolean(track.explicitContent),
      artworkUrl: safeArtworkUrl(track.artworkUrl || track.release?.image || track.image),
      licenceUrl: "",
      licenceLabel: "Partner-authorised catalogue stream",
      creatorLicense: "Commercial catalogue · territory and usage rights checked by partner gateway",
      copyrightNotice: [label ? `Label: ${label}` : "", licensor ? `Licensor: ${licensor}` : ""].filter(Boolean).join(" · "),
      permalink: "",
      playable: true,
      streamUrl: "",
      gatewayBaseUrl: gateway,
      country,
      releaseId,
      formatId,
      providerLabel: "Licensed catalogue"
    };
  }).filter(Boolean);
}
