import { createServer } from "node:http";
import { createHmac, createPrivateKey, randomBytes, sign as cryptoSign, timingSafeEqual } from "node:crypto";
import { Readable } from "node:stream";
import { isIP } from "node:net";
import { appendFile, chmod, mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const API_ROOT = "https://api.7digital.com";
const STREAM_ROOT = "https://stream.svc.7digital.net";
const CACHE_TTL_MS = 45 * 60 * 1000;
const STREAM_GRANT_TTL_MS = 60 * 1000;
const PLAYBACK_SESSION_TTL_MS = 30 * 60 * 1000;
const GATEWAY_DIR = dirname(fileURLToPath(import.meta.url));
const APPLE_API_ROOT = "https://api.music.apple.com/v1";

function asBoolean(value) {
  return String(value || "").trim().toLowerCase() === "true";
}

function getConfig(env = process.env) {
  return {
    consumerKey: String(env.MASSIVE_MUSIC_CONSUMER_KEY || "").trim(),
    consumerSecret: String(env.MASSIVE_MUSIC_CONSUMER_SECRET || "").trim(),
    formatId: String(env.MASSIVE_MUSIC_FORMAT_ID || "").trim(),
    countries: String(env.MASSIVE_MUSIC_COUNTRIES || "").split(",").map((value) => value.trim().toUpperCase()).filter((value) => /^[A-Z]{2}$/.test(value)),
    partnerApproved: asBoolean(env.MASSIVE_MUSIC_PARTNER_APPROVED),
    usageModelApproved: asBoolean(env.MASSIVE_MUSIC_USAGE_MODEL_APPROVED),
    catalogueStreamingEnabled: asBoolean(env.MASSIVE_MUSIC_CATALOGUE_STREAMING_ENABLED),
    webSecurityTested: asBoolean(env.MASSIVE_MUSIC_WEB_SECURITY_TESTED),
    bufferingPolicyApproved: asBoolean(env.MASSIVE_MUSIC_BUFFERING_POLICY_APPROVED),
    reportingApproved: asBoolean(env.MASSIVE_MUSIC_REPORTING_APPROVED),
    applicationApproved: asBoolean(env.MASSIVE_MUSIC_APPLICATION_APPROVED),
    usageType: String(env.MASSIVE_MUSIC_USAGE_TYPE || "adsupportedstreaming").trim().toLowerCase(),
    gatewayToken: String(env.MASSIVE_MUSIC_GATEWAY_TOKEN || ""),
    streamSigningSecret: String(env.MASSIVE_MUSIC_STREAM_SIGNING_SECRET || ""),
    allowedOrigins: String(env.MASSIVE_MUSIC_ALLOWED_ORIGINS || "").split(",").map((value) => value.trim()).filter(Boolean),
    appleTeamId: String(env.CENDORA_APPLE_TEAM_ID || "").trim(),
    appleKeyId: String(env.CENDORA_APPLE_KEY_ID || "").trim(),
    applePrivateKey: String(env.CENDORA_APPLE_PRIVATE_KEY || "").replace(/\\n/g, "\n"),
    applePrivateKeyPath: String(env.CENDORA_APPLE_PRIVATE_KEY_PATH || "").trim(),
    appleStorefront: String(env.CENDORA_APPLE_STOREFRONT || "IN").trim().toLowerCase(),
    applePlayerOrigin: String(env.CENDORA_APPLE_PLAYER_ORIGIN || "").trim().replace(/\/$/, ""),
    appleAllowedOrigins: String(env.CENDORA_APPLE_ALLOWED_ORIGINS || "").split(",").map((value) => value.trim()).filter(Boolean),
    trustProxy: asBoolean(env.MASSIVE_MUSIC_TRUST_PROXY),
    developmentCountry: String(env.MASSIVE_MUSIC_DEVELOPMENT_COUNTRY || "").trim().toUpperCase(),
    logBackupPath: resolve(String(env.MASSIVE_MUSIC_LOG_BACKUP_PATH || "./data/partner-playlogs.ndjson")),
    nodeEnv: String(env.NODE_ENV || process.env.NODE_ENV || "development"),
    port: Number(env.PORT || 8787)
  };
}

function isConfigured(config) {
  // This gateway implements the non-subscription catalogue stream, so only the
  // ad-supported catalogue usage type is permitted by this build.
  return Boolean(config.consumerKey && config.consumerSecret && /^\d+$/.test(config.formatId)
    && config.usageType === "adsupportedstreaming"
    && config.gatewayToken.length >= 24 && config.streamSigningSecret.length >= 32);
}

function missingApprovalGates(config) {
  const gates = [
    ["MASSIVE_MUSIC_PARTNER_APPROVED", config.partnerApproved],
    ["MASSIVE_MUSIC_USAGE_MODEL_APPROVED", config.usageModelApproved],
    ["MASSIVE_MUSIC_CATALOGUE_STREAMING_ENABLED", config.catalogueStreamingEnabled],
    ["MASSIVE_MUSIC_WEB_SECURITY_TESTED", config.webSecurityTested],
    ["MASSIVE_MUSIC_BUFFERING_POLICY_APPROVED", config.bufferingPolicyApproved],
    ["MASSIVE_MUSIC_REPORTING_APPROVED", config.reportingApproved],
    ["MASSIVE_MUSIC_APPLICATION_APPROVED", config.applicationApproved]
  ];
  return gates.filter(([, approved]) => !approved).map(([name]) => name);
}

function isEnabled(config) {
  return isConfigured(config) && missingApprovalGates(config).length === 0
    && config.countries.length > 0 && config.allowedOrigins.length > 0 && !config.allowedOrigins.includes("*");
}

function isExactHttpsOrigin(value) {
  try {
    const parsed = new URL(String(value || ""));
    return parsed.protocol === "https:" && parsed.origin === value;
  } catch {
    return false;
  }
}

function isAppleConfigured(config) {
  return Boolean(config.appleTeamId && /^[A-Z0-9]{10}$/.test(config.appleTeamId)
    && config.appleKeyId && /^[A-Z0-9]{10}$/.test(config.appleKeyId)
    && (config.applePrivateKey || config.applePrivateKeyPath)
    && /^[a-z]{2}$/.test(config.appleStorefront)
    && isExactHttpsOrigin(config.applePlayerOrigin)
    && config.appleAllowedOrigins.length > 0
    && config.appleAllowedOrigins.some((origin) => origin.startsWith("chrome-extension://"))
    && !config.appleAllowedOrigins.includes("*")
    && config.appleAllowedOrigins.every((origin) => {
      try {
        const parsed = new URL(origin);
        if (parsed.protocol === "chrome-extension:") return /^[a-p]{32}$/.test(parsed.host) && (parsed.pathname === "" || parsed.pathname === "/") && !parsed.search && !parsed.hash && `${parsed.protocol}//${parsed.host}` === origin;
        return parsed.protocol === "https:" && parsed.origin === origin;
      } catch { return false; }
    }));
}

async function readApplePrivateKey(config) {
  if (config.applePrivateKey) return config.applePrivateKey;
  if (!config.applePrivateKeyPath) throw new Error("Apple Music private key is not configured on the Cendora gateway.");
  return readFile(resolve(GATEWAY_DIR, config.applePrivateKeyPath), "utf8");
}

export function makeAppleDeveloperToken({ teamId, keyId, privateKey, origin = "" }, now = Date.now()) {
  if (!/^[A-Z0-9]{10}$/.test(String(teamId || "")) || !/^[A-Z0-9]{10}$/.test(String(keyId || ""))) {
    throw new Error("Apple Team ID and Key ID must each be 10 uppercase letters or digits.");
  }
  const issuedAt = Math.floor(now / 1000);
  const header = { alg: "ES256", kid: keyId, typ: "JWT" };
  const payload = { iss: teamId, iat: issuedAt, exp: issuedAt + 12 * 60 * 60 };
  if (origin) {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:" || parsed.origin !== origin) throw new Error("Apple Music player origin must be an HTTPS origin without a path.");
    payload.origin = [origin];
  }
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const signingInput = `${encode(header)}.${encode(payload)}`;
  const signature = cryptoSign("sha256", Buffer.from(signingInput), {
    key: createPrivateKey(privateKey),
    dsaEncoding: "ieee-p1363"
  }).toString("base64url");
  return `${signingInput}.${signature}`;
}

function appleArtworkUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.replace("{w}", "300").replace("{h}", "300").replace("{f}", "jpg"));
    return url.protocol === "https:" ? url.toString() : "";
  } catch { return ""; }
}

function mapAppleSong(raw) {
  const attributes = raw?.attributes || {};
  const appleSongId = String(attributes.playParams?.id || raw?.id || "");
  if (!appleSongId || !/^[A-Za-z0-9._-]{1,100}$/.test(appleSongId)) return null;
  if (attributes.isPlayable === false) return null;
  return {
    appleSongId,
    title: String(attributes.name || "Untitled track"),
    creator: String(attributes.artistName || "Unknown artist"),
    album: String(attributes.albumName || ""),
    duration: Math.max(0, Math.floor((Number(attributes.durationInMillis) || 0) / 1000)),
    artworkUrl: appleArtworkUrl(attributes.artwork?.url),
    permalink: typeof attributes.url === "string" && attributes.url.startsWith("https://") ? attributes.url : "",
    explicitContent: String(attributes.contentRating || "").toLowerCase() === "explicit",
    licenceLabel: "Apple Music · subscription required",
    playable: true
  };
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && timingSafeEqual(left, right);
}

function percentEncode(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

function normalizeOAuthPairs(url) {
  return [...url.searchParams.entries()]
    .map(([key, value]) => [percentEncode(key), percentEncode(value)])
    .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]))
    .map(([key, value]) => `${key}=${value}`).join("&");
}

export function makeOAuthSignedUrl(urlValue, consumerKey, consumerSecret, now = Date.now(), method = "POST") {
  const url = new URL(urlValue);
  url.searchParams.set("oauth_consumer_key", consumerKey);
  url.searchParams.set("oauth_nonce", randomBytes(16).toString("hex"));
  url.searchParams.set("oauth_signature_method", "HMAC-SHA1");
  url.searchParams.set("oauth_timestamp", String(Math.floor(now / 1000)));
  url.searchParams.set("oauth_version", "1.0");
  const baseUrl = `${url.protocol}//${url.host}${url.pathname}`;
  const baseString = [String(method || "POST").toUpperCase(), percentEncode(baseUrl), percentEncode(normalizeOAuthPairs(url))].join("&");
  const signingKey = `${percentEncode(consumerSecret)}&`;
  const signature = createHmac("sha1", signingKey).update(baseString).digest("base64");
  url.searchParams.set("oauth_signature", signature);
  return url;
}

function signStreamToken(config, trackId, country, formatId, expires) {
  return createHmac("sha256", config.streamSigningSecret)
    .update(`${trackId}.${country}.${formatId}.${expires}`)
    .digest("hex");
}

function secureArtwork(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || !(host === "7static.com" || host.endsWith(".7static.com") || host === "7digital.com" || host.endsWith(".7digital.com"))) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function supportsUsage(track, usageType) {
  const expected = usageType.replace(/[^a-z]/g, "");
  const available = Array.isArray(track?.availableFor) ? track.availableFor : [];
  return available.some((item) => String(item).toLowerCase().replace(/[^a-z]/g, "") === expected);
}

function trackFormatIds(track) {
  const ids = [];
  for (const pack of Array.isArray(track?.packages) ? track.packages : []) {
    for (const format of Array.isArray(pack?.formats) ? pack.formats : []) {
      if (format?.id != null) ids.push(String(format.id));
    }
  }
  for (const format of Array.isArray(track?.formats) ? track.formats : []) {
    if (format?.id != null) ids.push(String(format.id));
  }
  return [...new Set(ids)];
}

function makeStreamUrl(config, trackId, country, formatId, expires, grantId) {
  const signature = signStreamToken(config, `${trackId}.${grantId}`, country, formatId, expires);
  const url = new URL(`/api/music/stream/${encodeURIComponent(trackId)}`, "http://gateway.invalid");
  url.searchParams.set("country", country);
  url.searchParams.set("formatId", formatId);
  url.searchParams.set("expires", expires);
  url.searchParams.set("grant", grantId);
  url.searchParams.set("signature", signature);
  return url.pathname + url.search;
}

function mapTrack(raw, config, country) {
  const id = String(raw?.id || "");
  const releaseId = String(raw?.release?.id || raw?.releaseId || "");
  if (!/^\d+$/.test(id) || !/^\d+$/.test(releaseId) || !supportsUsage(raw, config.usageType)) return null;
  const returnedFormats = trackFormatIds(raw);
  // Fail closed: do not stream a catalogue item unless the partner response
  // explicitly advertises the exact licensed format configured for this app.
  if (!returnedFormats.includes(config.formatId)) return null;
  return {
    id,
    title: String(raw.title || "Untitled track"),
    duration: Number(raw.duration) || 0,
    releaseId,
    formatId: config.formatId,
    artist: raw.artist || { name: "Unknown artist" },
    licensor: raw.licensor || { name: "" },
    label: raw.label || { name: "" },
    artworkUrl: secureArtwork(raw.release?.image || raw.image),
    explicitContent: Boolean(raw.explicitContent),
    availableFor: Array.isArray(raw.availableFor) ? raw.availableFor : []
  };
}

function normalizeIpAddress(value) {
  let ip = String(value || "").trim();
  if (ip.startsWith("[") && ip.endsWith("]")) ip = ip.slice(1, -1);
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  const zoneIndex = ip.indexOf("%");
  if (zoneIndex >= 0) ip = ip.slice(0, zoneIndex);
  return isIP(ip) ? ip : "";
}

function getClientIp(req, config) {
  const socketIp = normalizeIpAddress(req.socket?.remoteAddress);
  if (!config.trustProxy) return socketIp;
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return normalizeIpAddress(forwarded) || socketIp;
}

function isLoopbackIp(ip) {
  return ip === "::1" || ip === "127.0.0.1" || ip.startsWith("127.");
}

async function lookupCountryFromIp(ip, fetchImpl) {
  if (!ip) throw new Error("Could not determine the listener's public IP address. Commercial catalogue is blocked.");
  const response = await fetchImpl(`https://api.country.is/${encodeURIComponent(ip)}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8_000)
  });
  const payload = await response.json().catch(() => null);
  const country = String(payload?.country || "").toUpperCase();
  if (!response.ok || !/^[A-Z]{2}$/.test(country)) {
    throw new Error("Could not verify your country from your IP address. Commercial streaming is blocked for safety.");
  }
  return country;
}

function cookieValue(req, name) {
  const cookies = String(req.headers.cookie || "").split(";");
  for (const entry of cookies) {
    const separator = entry.indexOf("=");
    if (separator < 0) continue;
    if (entry.slice(0, separator).trim() === name) return entry.slice(separator + 1).trim();
  }
  return "";
}

function setCors(req, res, config) {
  const origin = req.headers.origin || "";
  if (!origin) return true;
  const allAllowedOrigins = [...new Set([...config.allowedOrigins, ...config.appleAllowedOrigins, ...(config.applePlayerOrigin ? [config.applePlayerOrigin] : [])])];
  const allowed = allAllowedOrigins.includes("*") || allAllowedOrigins.includes(origin);
  if (!allowed) return false;
  res.setHeader("Access-Control-Allow-Origin", allAllowedOrigins.includes("*") ? "*" : origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, Range");
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Expose-Headers", "Accept-Ranges, Content-Length, Content-Range, Content-Type");
  return true;
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(payload));
}

function checkRateLimit(req, res, action, maxPerMinute, rateWindows, config) {
  const ip = getClientIp(req, config) || "unknown";
  const key = `${action}:${ip}`;
  const now = Date.now();
  const current = rateWindows.get(key);
  if (!current || now - current.start >= 60_000) {
    rateWindows.set(key, { start: now, count: 1 });
    return true;
  }
  current.count += 1;
  if (current.count <= maxPerMinute) return true;
  sendJson(res, 429, { error: "Too many requests to the partner gateway. Try again shortly." });
  return false;
}

function authorizeGateway(req, config) {
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  return config.gatewayToken && safeEqual(token, config.gatewayToken);
}

function requireEnabled(config, res) {
  if (!isConfigured(config)) {
    sendJson(res, 503, { error: "MassiveMusic partner gateway is not configured. Add partner credentials and a permitted stream format on the server." });
    return false;
  }
  const missing = missingApprovalGates(config);
  if (missing.length) {
    sendJson(res, 403, {
      error: "Commercial catalogue access is disabled until every rights, usage-model, security, buffering, reporting and application approval gate is complete.",
      missingGates: missing
    });
    return false;
  }
  if (!config.countries.length || !config.allowedOrigins.length || config.allowedOrigins.includes("*")) {
    sendJson(res, 403, {
      error: "Commercial catalogue access also requires at least one approved territory and exact browser origin. Wildcard CORS is not permitted."
    });
    return false;
  }
  return true;
}

async function readJson(req, maxBytes = 256 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new Error("Request body is too large.");
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

function validateLogRecord(record, config, country) {
  const trackId = String(record?.trackId || "");
  const releaseId = String(record?.releaseId || "");
  const formatId = String(record?.formatId || "");
  const duration = Number(record?.totalTimePlayed);
  const dateTimePlayed = String(record?.dateTimePlayed || "");
  const dateMs = Date.parse(dateTimePlayed);
  const endReason = String(record?.endReason || "");
  if (!/^\d+$/.test(trackId) || !/^\d+$/.test(releaseId) || formatId !== config.formatId) return "The play log contains an invalid track, release or approved format identifier.";
  if (!Number.isInteger(duration) || duration < 0 || duration > 60) return "Each catalogue play log segment must report between 0 and 60 seconds.";
  const oldestAllowed = new Date();
  oldestAllowed.setUTCMonth(oldestAllowed.getUTCMonth() - 2);
  if (!Number.isFinite(dateMs) || dateMs > Date.now() + 60_000 || dateMs < oldestAllowed.getTime()) return "The play log timestamp is invalid or outside the two-month reporting window.";
  if (!["naturalEnd", "userSkipped", "other"].includes(endReason)) return "The play log has an unsupported end reason.";
  return "";
}

export function createGatewayServer({ env = process.env, fetchImpl = globalThis.fetch, resolveCountry = null, logger = console, appendAudit = null, clock = () => Date.now() } = {}) {
  const config = getConfig(env);
  const searchCache = new Map();
  const streamGrants = new Map();
  const playbackSessions = new Map();
  const rateWindows = new Map();
  const geoCache = new Map();
  const acknowledgedBatches = new Map();
  const auditRecoveryPromise = (async () => {
    if (appendAudit) return;
    try {
      const contents = await readFile(config.logBackupPath, "utf8");
      for (const line of contents.split(/\r?\n/)) {
        if (!line.trim()) continue;
        try {
          const entry = JSON.parse(line);
          if (entry?.event === "play-log-delivery-result" && entry.status === "acknowledged"
              && entry.batchId && entry.digest) {
            acknowledgedBatches.set(String(entry.batchId), String(entry.digest));
          }
        } catch { /* ignore one malformed backup line and continue recovery */ }
      }
    } catch (error) {
      if (error?.code !== "ENOENT") logger.error?.("Could not recover acknowledged play-log batches:", error);
    }
  })();

  async function writeAuditEntry(entry) {
    if (appendAudit) {
      await appendAudit(entry);
      return;
    }
    const filePath = config.logBackupPath;
    await mkdir(dirname(filePath), { recursive: true, mode: 0o700 });
    await appendFile(filePath, `${JSON.stringify(entry)}\n`, { encoding: "utf8", mode: 0o600 });
    await chmod(filePath, 0o600).catch(() => {});
  }

  async function resolveRequestCountry(req) {
    const ip = getClientIp(req, config);
    if (config.developmentCountry && config.nodeEnv !== "production" && isLoopbackIp(ip)) {
      return config.developmentCountry;
    }
    if (typeof resolveCountry === "function") {
      const value = String(await resolveCountry(ip, req) || "").toUpperCase();
      if (!/^[A-Z]{2}$/.test(value)) throw new Error("The IP country resolver returned an invalid country code.");
      return value;
    }
    if (!ip || isLoopbackIp(ip)) throw new Error("Could not determine the listener's public IP address. Configure a trusted proxy or IP country resolver.");
    const cached = geoCache.get(ip);
    if (cached && cached.expiresAt > Date.now()) return cached.country;
    const country = await lookupCountryFromIp(ip, fetchImpl);
    geoCache.set(ip, { country, expiresAt: Date.now() + 15 * 60 * 1000 });
    if (geoCache.size > 10_000) {
      const now = Date.now();
      for (const [cachedIp, entry] of geoCache) if (entry.expiresAt <= now) geoCache.delete(cachedIp);
      if (geoCache.size > 10_000) geoCache.delete(geoCache.keys().next().value);
    }
    return country;
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (!setCors(req, res, config)) {
      sendJson(res, 403, { error: "This browser origin is not allowed by the partner gateway." });
      return;
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === "GET" && url.pathname === "/apple-player") {
      try {
        const html = await readFile(resolve(GATEWAY_DIR, "public/apple-player.html"));
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "strict-origin-when-cross-origin",
          "Content-Security-Policy": "default-src 'self'; script-src 'self' https://js-cdn.music.apple.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; media-src 'self' blob: https:; connect-src 'self' https:; frame-src https:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
        });
        res.end(html);
      } catch {
        sendJson(res, 404, { error: "Cendora Apple Music player page is not installed on this gateway." });
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/apple-player.css") {
      try {
        const stylesheet = await readFile(resolve(GATEWAY_DIR, "public/apple-player.css"));
        res.writeHead(200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" });
        res.end(stylesheet);
      } catch { sendJson(res, 404, { error: "Cendora Apple Music player stylesheet is not installed." }); }
      return;
    }

    if (req.method === "GET" && url.pathname === "/apple-player.js") {
      try {
        const script = await readFile(resolve(GATEWAY_DIR, "public/apple-player.js"));
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" });
        res.end(script);
      } catch { sendJson(res, 404, { error: "Cendora Apple Music player script is not installed." }); }
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/apple/status") {
      if (!checkRateLimit(req, res, "apple-status", 60, rateWindows, config)) return;
      let configured = isAppleConfigured(config);
      if (configured) {
        try {
          // Validate that the configured key can actually sign a token; this
          // catches a missing, unreadable, or malformed .p8 file up front.
          const privateKey = await readApplePrivateKey(config);
          makeAppleDeveloperToken({
            teamId: config.appleTeamId,
            keyId: config.appleKeyId,
            privateKey,
            origin: config.applePlayerOrigin
          }, clock());
        } catch (error) {
          configured = false;
          logger.warn?.("Apple Music gateway credentials are not ready:", error?.message || error);
        }
      }
      sendJson(res, 200, {
        provider: "applemusic",
        configured,
        storefront: config.appleStorefront,
        playerUrl: configured ? "/apple-player" : "",
        message: configured
          ? "Apple Music catalogue search and the MusicKit web player are configured. Full playback still requires the listener to authorize an eligible Apple Music subscription."
          : "Apple Music is not ready. Configure a valid Team ID, Key ID, readable .p8 private key, exact HTTPS player origin and exact allowed extension origin."
      });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/apple/developer-token") {
      if (!checkRateLimit(req, res, "apple-token", 30, rateWindows, config)) return;
      if (!isAppleConfigured(config)) {
        sendJson(res, 503, { error: "Apple Music developer credentials are not configured on this Cendora gateway." });
        return;
      }
      if (!config.applePlayerOrigin) {
        sendJson(res, 503, { error: "Set CENDORA_APPLE_PLAYER_ORIGIN to the exact HTTPS origin hosting the Apple Music player." });
        return;
      }
      const origin = String(req.headers.origin || "");
      const hostMatches = new URL(config.applePlayerOrigin).host === String(req.headers.host || "");
      if ((origin && origin !== config.applePlayerOrigin) || (!origin && !hostMatches)) {
        sendJson(res, 403, { error: "Apple developer tokens are available only to the configured Cendora player origin." });
        return;
      }
      try {
        const privateKey = await readApplePrivateKey(config);
        const developerToken = makeAppleDeveloperToken({
          teamId: config.appleTeamId,
          keyId: config.appleKeyId,
          privateKey,
          origin: config.applePlayerOrigin
        }, clock());
        sendJson(res, 200, { developerToken, expiresIn: 43200, origin: config.applePlayerOrigin });
      } catch (error) {
        logger.error?.("Could not create Apple Music developer token:", error?.message || error);
        sendJson(res, 500, { error: "Could not sign the Apple Music developer token. Check the .p8 key and Apple identifiers." });
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/apple/search") {
      if (!checkRateLimit(req, res, "apple-search", 30, rateWindows, config)) return;
      if (!isAppleConfigured(config)) {
        sendJson(res, 503, { error: "Apple Music catalogue search is not configured on this Cendora gateway." });
        return;
      }
      const term = String(url.searchParams.get("term") || "").trim();
      const storefront = String(url.searchParams.get("storefront") || config.appleStorefront).trim().toLowerCase();
      const requestedTypes = String(url.searchParams.get("types") || "songs").trim().toLowerCase();
      const limit = Math.max(1, Math.min(25, Number(url.searchParams.get("limit")) || 20));
      if (!term || term.length > 100) {
        sendJson(res, 400, { error: "Enter a search term between 1 and 100 characters." });
        return;
      }
      if (!/^[a-z]{2}$/.test(storefront) || requestedTypes !== "songs") {
        sendJson(res, 400, { error: "Apple Music search supports a two-letter storefront and song results only." });
        return;
      }
      try {
        const privateKey = await readApplePrivateKey(config);
        const developerToken = makeAppleDeveloperToken({
          teamId: config.appleTeamId,
          keyId: config.appleKeyId,
          privateKey,
          origin: config.applePlayerOrigin || ""
        }, clock());
        const upstreamUrl = new URL(`${APPLE_API_ROOT}/catalog/${storefront}/search`);
        upstreamUrl.searchParams.set("term", term);
        upstreamUrl.searchParams.set("types", "songs");
        upstreamUrl.searchParams.set("limit", String(limit));
        const headers = { Accept: "application/json", Authorization: `Bearer ${developerToken}` };
        if (config.applePlayerOrigin) headers.Origin = config.applePlayerOrigin;
        const upstream = await fetchImpl(upstreamUrl, { headers, signal: AbortSignal.timeout(12_000) });
        const payload = await upstream.json().catch(() => null);
        if (!upstream.ok) {
          sendJson(res, upstream.status, { error: payload?.errors?.[0]?.detail || `Apple Music API returned HTTP ${upstream.status}.` });
          return;
        }
        const rawTracks = Array.isArray(payload?.results?.songs?.data) ? payload.results.songs.data : [];
        const tracks = rawTracks.map(mapAppleSong).filter(Boolean);
        sendJson(res, 200, { storefront, tracks, count: tracks.length });
      } catch (error) {
        logger.error?.("Apple Music catalogue search failed:", error?.message || error);
        sendJson(res, 502, { error: error?.message || "Apple Music catalogue search failed." });
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/health") {
      const enabled = isEnabled(config);
      sendJson(res, 200, {
        service: "Cendora music gateway",
        configured: isConfigured(config),
        partnerApproved: config.partnerApproved,
        commercialStreamingEnabled: enabled,
        missingGates: missingApprovalGates(config),
        countries: config.countries,
        message: enabled
          ? "Partner catalogue is enabled for the configured territories."
          : "Partner gateway is not live. Written rights approval, compliance sign-off and server credentials are required."
      });
      return;
    }

    const isSignedAudioRequest = req.method === "GET" && /^\/api\/music\/stream\/\d+$/.test(url.pathname);
    if (url.pathname.startsWith("/api/music/") && !isSignedAudioRequest && !authorizeGateway(req, config)) {
      sendJson(res, 401, { error: "Gateway access token is missing or invalid." });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/music/status") {
      if (!checkRateLimit(req, res, "status", 60, rateWindows, config)) return;
      try {
        const country = await resolveRequestCountry(req);
        const enabled = isEnabled(config) && config.countries.includes(country);
        sendJson(res, 200, {
          service: "Cendora music gateway",
          configured: isConfigured(config),
          partnerApproved: config.partnerApproved,
          commercialStreamingEnabled: enabled,
          missingGates: missingApprovalGates(config),
          countries: config.countries,
          country,
          countrySource: "listener IP",
          message: enabled
            ? "Partner catalogue is enabled for the IP-detected territory."
            : `Partner catalogue is not enabled for the IP-detected territory (${country}). Written rights approval, compliance sign-off and server credentials are required.`
        });
      } catch (error) {
        sendJson(res, 503, { error: error?.message || "Could not verify the listener's country." });
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/music/search") {
      if (!checkRateLimit(req, res, "search", 30, rateWindows, config)) return;
      if (!requireEnabled(config, res)) return;
      const query = String(url.searchParams.get("q") || "").trim();
      const requestedCountry = String(url.searchParams.get("country") || "").toUpperCase();
      if (query.length < 1 || query.length > 120) {
        sendJson(res, 400, { error: "Search text must be between 1 and 120 characters." });
        return;
      }
      let country;
      try { country = await resolveRequestCountry(req); }
      catch (error) {
        sendJson(res, 503, { error: error?.message || "Could not verify the listener's country." });
        return;
      }
      if (!config.countries.includes(country)) {
        sendJson(res, 403, { error: `Commercial streaming is not licensed for the IP-detected territory ${country}.` });
        return;
      }
      if (requestedCountry !== country) {
        sendJson(res, 403, { error: "The requested territory does not match the listener's IP-detected country." });
        return;
      }
      const upstreamUrl = new URL("/track/search", API_ROOT);
      upstreamUrl.searchParams.set("q", query);
      upstreamUrl.searchParams.set("oauth_consumer_key", config.consumerKey);
      upstreamUrl.searchParams.set("country", country);
      upstreamUrl.searchParams.set("pageSize", "30");
      upstreamUrl.searchParams.set("usageTypes", config.usageType);
      upstreamUrl.searchParams.set("excludeExplicitContent", "false");
      try {
        const upstream = await fetchImpl(upstreamUrl, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
        const payload = await upstream.json().catch(() => null);
        if (!upstream.ok) {
          sendJson(res, upstream.status, { error: payload?.error || `MassiveMusic catalogue returned HTTP ${upstream.status}.` });
          return;
        }
        const rawResults = Array.isArray(payload?.results) ? payload.results : [];
        const results = rawResults.map((raw) => mapTrack(raw, config, country)).filter(Boolean);
        for (const item of results) {
          searchCache.set(`${country}:${item.id}`, { releaseId: item.releaseId, formatId: item.formatId, expiresAt: Date.now() + CACHE_TTL_MS });
        }
        sendJson(res, 200, { results, estimatedTotalItems: Number(payload?.estimatedTotalItems) || results.length, country, usageType: config.usageType });
      } catch (error) {
        logger.error?.("MassiveMusic search failed:", error);
        sendJson(res, 502, { error: error?.message || "Could not reach the MassiveMusic catalogue." });
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/music/stream-grant") {
      if (!checkRateLimit(req, res, "grant", 60, rateWindows, config)) return;
      if (!requireEnabled(config, res)) return;
      try {
        const body = await readJson(req, 16 * 1024);
        const trackId = String(body.trackId || "");
        const releaseId = String(body.releaseId || "");
        const formatId = String(body.formatId || "");
        const country = String(body.country || "").toUpperCase();
        const detectedCountry = await resolveRequestCountry(req);
        const cached = searchCache.get(`${country}:${trackId}`);
        if (!/^\d+$/.test(trackId) || !/^\d+$/.test(releaseId) || formatId !== config.formatId
            || !config.countries.includes(detectedCountry) || detectedCountry !== country
            || !cached || cached.expiresAt < Date.now() || cached.releaseId !== releaseId || cached.formatId !== formatId) {
          sendJson(res, 403, { error: "A valid recent search result and IP-verified territory are required before streaming." });
          return;
        }
        const grantId = randomBytes(18).toString("base64url");
        const now = clock();
        const expires = String(Math.floor((now + STREAM_GRANT_TTL_MS) / 1000));
        const streamUrl = makeStreamUrl(config, trackId, country, formatId, expires, grantId);
        streamGrants.set(grantId, {
          trackId, releaseId, country, formatId,
          expiresAt: Number(expires) * 1000,
          used: false
        });
        if (streamGrants.size > 10_000) {
          const cleanupTime = clock();
          for (const [id, entry] of streamGrants) {
            if (entry.expiresAt + PLAYBACK_SESSION_TTL_MS <= cleanupTime) streamGrants.delete(id);
          }
          if (streamGrants.size > 10_000) streamGrants.delete(streamGrants.keys().next().value);
        }
        sendJson(res, 200, { streamUrl, expiresAt: Number(expires) * 1000 });
      } catch (error) {
        sendJson(res, 503, { error: error?.message || "Could not issue a one-time stream grant." });
      }
      return;
    }

    const streamMatch = url.pathname.match(/^\/api\/music\/stream\/(\d+)$/);
    if (req.method === "GET" && streamMatch) {
      if (!checkRateLimit(req, res, "stream", 240, rateWindows, config)) return;
      if (!requireEnabled(config, res)) return;
      const trackId = streamMatch[1];
      const country = String(url.searchParams.get("country") || "").toUpperCase();
      const formatId = String(url.searchParams.get("formatId") || "");
      const expires = String(url.searchParams.get("expires") || "");
      const grantId = String(url.searchParams.get("grant") || "");
      const signature = String(url.searchParams.get("signature") || "");
      const grant = streamGrants.get(grantId);
      const expected = signStreamToken(config, `${trackId}.${grantId}`, country, formatId, expires);
      let detectedCountry;
      try { detectedCountry = await resolveRequestCountry(req); }
      catch (error) {
        sendJson(res, 503, { error: error?.message || "Could not verify the listener's country." });
        return;
      }
      if (!config.countries.includes(country) || detectedCountry !== country || !grant
          || grant.trackId !== trackId || grant.country !== country || grant.formatId !== formatId
          || Number(expires) !== Math.floor(grant.expiresAt / 1000)
          || !/^\d+$/.test(expires) || !safeEqual(signature, expected)) {
        sendJson(res, 403, { error: "This one-time stream grant is invalid or not authorised for this IP-detected territory." });
        return;
      }

      const sessionCookieName = "sw_playback";
      const sessionCookie = cookieValue(req, sessionCookieName);
      let session = null;
      if (sessionCookie) {
        const [sessionId, sessionSignature] = sessionCookie.split(".");
        const expectedSessionSignature = createHmac("sha256", config.streamSigningSecret)
          .update(`${sessionId}.${trackId}.${country}.${formatId}`).digest("hex");
        const storedSession = playbackSessions.get(sessionId);
        if (storedSession && storedSession.expiresAt > clock() && storedSession.trackId === trackId
            && storedSession.country === country && storedSession.formatId === formatId
            && safeEqual(sessionSignature, expectedSessionSignature)) {
          session = storedSession;
        }
      }

      const isFirstUse = !session;
      if (isFirstUse) {
        // A valid session cookie authorises subsequent byte-range reads even
        // after the one-minute bootstrap URL expires. Without that session,
        // the grant must still be fresh and unused.
        if (grant.expiresAt < clock() || grant.used) {
          sendJson(res, 403, { error: "This one-time stream URL has expired or has already been used. Request a new playback grant." });
          return;
        }
        grant.used = true;
        const sessionId = randomBytes(24).toString("base64url");
        const sessionExpiresAt = clock() + PLAYBACK_SESSION_TTL_MS;
        const sessionSignature = createHmac("sha256", config.streamSigningSecret)
          .update(`${sessionId}.${trackId}.${country}.${formatId}`).digest("hex");
        session = { trackId, country, formatId, expiresAt: sessionExpiresAt };
        playbackSessions.set(sessionId, session);
        res.setHeader("Set-Cookie", `${sessionCookieName}=${sessionId}.${sessionSignature}; Path=/api/music/stream/${trackId}; Max-Age=1800; HttpOnly; Secure; SameSite=None; Partitioned`);
        if (playbackSessions.size > 10_000) {
          const now = Date.now();
          for (const [id, entry] of playbackSessions) if (entry.expiresAt <= now) playbackSessions.delete(id);
          if (playbackSessions.size > 10_000) playbackSessions.delete(playbackSessions.keys().next().value);
        }
      }
      const upstreamUrl = new URL("/stream/catalogue", STREAM_ROOT);
      upstreamUrl.searchParams.set("country", country);
      upstreamUrl.searchParams.set("trackid", trackId);
      upstreamUrl.searchParams.set("formatid", formatId);
      // MassiveMusic documents OAuth signing for catalogue stream delivery;
      // sign the HTTPS URL on the trusted server, never in the extension.
      const signedUpstreamUrl = makeOAuthSignedUrl(upstreamUrl, config.consumerKey, config.consumerSecret, clock(), "GET");
      try {
        const headers = { Accept: "audio/mpeg, audio/*;q=0.9, */*;q=0.1" };
        if (req.headers.range) headers.Range = req.headers.range;
        const upstream = await fetchImpl(signedUpstreamUrl, { headers, signal: AbortSignal.timeout(120_000) });
        const upstreamType = String(upstream.headers.get("content-type") || "").toLowerCase();
        if (!upstream.ok || !upstream.body || upstreamType.includes("application/json") || upstreamType.startsWith("text/")) {
          const text = await upstream.text().catch(() => "");
          const errorStatus = upstream.ok ? 502 : upstream.status;
          sendJson(res, errorStatus || 502, { error: text.slice(0, 500) || `MassiveMusic stream returned HTTP ${upstream.status}.` });
          return;
        }
        const responseHeaders = {
          "Content-Type": upstream.headers.get("content-type") || "audio/mpeg",
          "Cache-Control": "no-store, no-cache, must-revalidate",
          "Accept-Ranges": upstream.headers.get("accept-ranges") || "bytes",
          "X-Content-Type-Options": "nosniff"
        };
        for (const name of ["content-length", "content-range"]) {
          const value = upstream.headers.get(name);
          if (value) responseHeaders[name] = value;
        }
        res.writeHead(upstream.status, responseHeaders);
        Readable.fromWeb(upstream.body).on("error", (error) => {
          logger.warn?.("Commercial stream pipe ended:", error?.message);
          if (!res.headersSent) res.writeHead(502);
          res.destroy();
        }).pipe(res);
      } catch (error) {
        logger.error?.("MassiveMusic stream proxy failed:", error);
        if (!res.headersSent) sendJson(res, 502, { error: "The licensed stream could not be reached." });
        else res.destroy();
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/music/log") {
      if (!checkRateLimit(req, res, "logs", 10, rateWindows, config)) return;
      if (!requireEnabled(config, res)) return;
      const authCountry = String(url.searchParams.get("country") || "").toUpperCase();
      if (!config.countries.includes(authCountry)) {
        sendJson(res, 403, { error: "The reporting authorisation territory is not enabled." });
        return;
      }
      try {
        const detectedCountry = await resolveRequestCountry(req);
        if (!config.countries.includes(detectedCountry) || detectedCountry !== authCountry) {
          sendJson(res, 403, { error: "The play-log territory must match the listener's IP-detected, approved country." });
          return;
        }
        const body = await readJson(req);
        const records = Array.isArray(body?.records) ? body.records : [];
        if (records.length < 1 || records.length > 100) {
          sendJson(res, 400, { error: "Submit between 1 and 100 play-log records per batch." });
          return;
        }
        const invalidIndex = records.findIndex((record) => {
          if (!record || typeof record !== "object" || Array.isArray(record)) return true;
          const recordCountry = String(record.country || "").toUpperCase();
          const error = !config.countries.includes(recordCountry)
            ? "The play log country is not enabled for this partner agreement."
            : validateLogRecord(record, config, recordCountry);
          return Boolean(error);
        });
        if (invalidIndex >= 0) {
          const invalidRecord = records[invalidIndex];
          const invalidCountry = String(invalidRecord?.country || "").toUpperCase();
          const error = !invalidRecord || typeof invalidRecord !== "object" || Array.isArray(invalidRecord)
            ? "A play-log record must be a JSON object."
            : !config.countries.includes(invalidCountry)
              ? "The play log country is not enabled for this partner agreement."
              : validateLogRecord(invalidRecord, config, invalidCountry);
          sendJson(res, 400, { error, index: invalidIndex });
          return;
        }
        const reportingCountry = String(records[0].country || authCountry).toUpperCase();
        if (records.some((record) => String(record.country || "").toUpperCase() !== reportingCountry)) {
          sendJson(res, 400, { error: "A play-log batch must contain one reporting territory." });
          return;
        }
        if (reportingCountry !== authCountry) {
          sendJson(res, 403, { error: "The reporting territory must match the country supplied for this play-log batch." });
          return;
        }
        if (String(body.userId || "").length > 255 || String(body.userAgent || "").length > 255) {
          sendJson(res, 400, { error: "The pseudonymous user ID and user agent must each be at most 255 characters." });
          return;
        }
        const oauthUrl = makeOAuthSignedUrl(`${API_ROOT}/1.2/user/catalogue/log?country=${encodeURIComponent(reportingCountry)}`, config.consumerKey, config.consumerSecret);
        const playLogItem = records.map((record) => ({
          endReason: String(record.endReason),
          userId: String(body.userId || ""),
          userAgent: String(body.userAgent || "Cendora Chrome Extension").slice(0, 255),
          totalTimePlayed: String(record.totalTimePlayed),
          dateTimePlayed: String(record.dateTimePlayed),
          formatId: String(record.formatId),
          releaseId: String(record.releaseId),
          trackId: String(record.trackId),
          country: String(record.country).toUpperCase()
        }));
        if (!String(body.userId || "").trim() || !String(body.userAgent || "").trim()) {
          sendJson(res, 400, { error: "A stable pseudonymous userId and userAgent are required for rights-holder reporting." });
          return;
        }
        const batchId = String(body.batchId || "");
        if (!/^[A-Za-z0-9_-]{8,100}$/.test(batchId)) {
          sendJson(res, 400, { error: "A stable batchId is required so retried play logs cannot be submitted twice." });
          return;
        }
        const digest = createHmac("sha256", config.streamSigningSecret)
          .update(JSON.stringify(playLogItem)).digest("hex");
        await auditRecoveryPromise;
        const priorDigest = acknowledgedBatches.get(batchId);
        if (priorDigest) {
          if (priorDigest !== digest) {
            sendJson(res, 409, { error: "This play-log batch ID was already used with different contents." });
            return;
          }
          sendJson(res, 200, { ok: true, submitted: playLogItem.length, duplicate: true });
          return;
        }
        const auditEntry = {
          event: "play-log-submission",
          status: "pending",
          batchId,
          digest,
          submittedAt: new Date(clock()).toISOString(),
          userId: String(body.userId),
          userAgent: String(body.userAgent || "Cendora Chrome Extension").slice(0, 255),
          country: reportingCountry,
          recordCount: playLogItem.length,
          playLogItem
        };
        // Persist the exact rights-holder usage payload before forwarding it.
        // If the upstream call fails, the backup remains available for audit/retry.
        await writeAuditEntry(auditEntry);
        const upstream = await fetchImpl(oauthUrl, {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ playLogItem }),
          signal: AbortSignal.timeout(20_000)
        });
        const payload = await upstream.json().catch(() => null);
        if (!upstream.ok) {
          await writeAuditEntry({
            event: "play-log-delivery-result",
            status: "rejected",
            batchId,
            digest,
            recordedAt: new Date(clock()).toISOString(),
            country: reportingCountry,
            recordCount: playLogItem.length,
            upstreamStatus: upstream.status,
            error: String(payload?.error || payload?.message || `MassiveMusic logging returned HTTP ${upstream.status}.`).slice(0, 500)
          });
          sendJson(res, upstream.status, { error: payload?.error || payload?.message || `MassiveMusic logging returned HTTP ${upstream.status}.` });
          return;
        }
        acknowledgedBatches.set(batchId, digest);
        try {
          await writeAuditEntry({
            event: "play-log-delivery-result",
            status: "acknowledged",
            batchId,
            digest,
            recordedAt: new Date(clock()).toISOString(),
            country: reportingCountry,
            recordCount: playLogItem.length,
            upstreamStatus: upstream.status
          });
        } catch (auditError) {
          // The exact submission was already backed up before sending it.
          // Keep it acknowledged in memory to avoid a duplicate if the client retries.
          logger.error?.("Could not persist play-log acknowledgement:", auditError);
        }
        sendJson(res, 200, { ok: true, submitted: playLogItem.length, result: payload });
      } catch (error) {
        logger.error?.("MassiveMusic usage logging failed:", error);
        sendJson(res, 502, { error: error?.message || "Could not submit commercial play logs." });
      }
      return;
    }

    sendJson(res, 404, { error: "Route not found." });
  });

  return server;
}

if (import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const config = getConfig();
  const server = createGatewayServer();
  server.listen(config.port, "0.0.0.0", () => {
    console.log(`Cendora music gateway listening on ${config.port}`);
    console.log(`MassiveMusic gateway is ${isEnabled(config) ? "ENABLED" : "DISABLED"}.`);
    if (!isEnabled(config)) console.log("Partner access stays disabled until credentials, rights approval and compliance enablement are configured.");
  });
}
