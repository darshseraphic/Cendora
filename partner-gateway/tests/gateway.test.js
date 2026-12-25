import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, verify as cryptoVerify } from "node:crypto";
import { createGatewayServer, makeOAuthSignedUrl, makeAppleDeveloperToken } from "../server.mjs";

const GATEWAY_TOKEN = "g".repeat(32);
const PARTNER_ENV = {
  PORT: "0",
  MASSIVE_MUSIC_CONSUMER_KEY: "consumer-key",
  MASSIVE_MUSIC_CONSUMER_SECRET: "consumer-secret",
  MASSIVE_MUSIC_FORMAT_ID: "56",
  MASSIVE_MUSIC_USAGE_TYPE: "adsupportedstreaming",
  MASSIVE_MUSIC_COUNTRIES: "IN,GB",
  MASSIVE_MUSIC_PARTNER_APPROVED: "true",
  MASSIVE_MUSIC_USAGE_MODEL_APPROVED: "true",
  MASSIVE_MUSIC_CATALOGUE_STREAMING_ENABLED: "true",
  MASSIVE_MUSIC_WEB_SECURITY_TESTED: "true",
  MASSIVE_MUSIC_BUFFERING_POLICY_APPROVED: "true",
  MASSIVE_MUSIC_REPORTING_APPROVED: "true",
  MASSIVE_MUSIC_APPLICATION_APPROVED: "true",
  MASSIVE_MUSIC_GATEWAY_TOKEN: GATEWAY_TOKEN,
  MASSIVE_MUSIC_STREAM_SIGNING_SECRET: "s".repeat(48),
  MASSIVE_MUSIC_ALLOWED_ORIGINS: "chrome-extension://test-extension"
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" }
  });
}

function partnerTrack(id, overrides = {}) {
  return {
    id,
    title: `Licensed track ${id}`,
    duration: 211,
    availableFor: ["adSupportedStreaming"],
    release: {
      id: 9000 + id,
      image: "https://images.7static.com/artwork.jpg"
    },
    artist: { id: 700 + id, name: `Artist ${id}` },
    label: { name: "Test label" },
    licensor: { name: "Test licensor" },
    packages: [{ id: 1, formats: [{ id: 56, name: "MP3" }] }],
    ...overrides
  };
}

async function withServer(fetchImpl, callback, env = PARTNER_ENV, resolveCountry = async () => "IN", extras = {}) {
  const server = createGatewayServer({ env, fetchImpl, resolveCountry, logger: { error() {}, warn() {} }, appendAudit: async () => {}, ...extras });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await callback(baseUrl);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test("partner gateway remains disabled until explicit approval and credentials are configured", async () => {
  await withServer(async () => jsonResponse({ results: [] }), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health`);
    const status = await response.json();
    assert.equal(status.commercialStreamingEnabled, false);
    assert.ok(status.missingGates.includes("MASSIVE_MUSIC_USAGE_MODEL_APPROVED"));
    assert.ok(status.missingGates.includes("MASSIVE_MUSIC_BUFFERING_POLICY_APPROVED"));
    const protectedStatus = await fetch(`${baseUrl}/api/music/status?country=IN`);
    assert.equal(protectedStatus.status, 401);
  }, {
    PORT: "0",
    MASSIVE_MUSIC_COUNTRIES: "IN",
    MASSIVE_MUSIC_PARTNER_APPROVED: "false",
    MASSIVE_MUSIC_CATALOGUE_STREAMING_ENABLED: "false"
  });
});

test("partner gateway authenticates, filters catalogue usage and returns signed streams", async () => {
  const calls = [];
  let now = Date.now();
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    if (url.hostname === "api.7digital.com" && url.pathname === "/track/search") {
      return jsonResponse({
        estimatedTotalItems: 2,
        results: [
          partnerTrack(123),
          partnerTrack(124, { availableFor: ["subscriptionStreaming"] }),
          partnerTrack(125, { packages: [{ id: 1, formats: [{ id: 99, name: "Other format" }] }] })
        ]
      });
    }
    if (url.hostname === "stream.svc.7digital.net" && url.pathname === "/stream/catalogue") {
      assert.ok(["bytes=0-4", "bytes=5-9"].includes(init.headers.Range));
      return new Response(Buffer.from(init.headers.Range === "bytes=0-4" ? "audio" : "track"), {
        status: 206,
        headers: {
          "content-type": "audio/mpeg",
          "content-length": "5",
          "content-range": init.headers.Range === "bytes=0-4" ? "bytes 0-4/20" : "bytes 5-9/20",
          "accept-ranges": "bytes"
        }
      });
    }
    throw new Error(`Unexpected upstream request: ${url}`);
  };

  await withServer(fetchImpl, async (baseUrl) => {
    const unauthorised = await fetch(`${baseUrl}/api/music/status?country=IN`);
    assert.equal(unauthorised.status, 401);

    const statusResponse = await fetch(`${baseUrl}/api/music/status`, {
      headers: { Authorization: `Bearer ${GATEWAY_TOKEN}` }
    });
    const status = await statusResponse.json();
    assert.equal(status.commercialStreamingEnabled, true);
    assert.equal(status.country, "IN");
    assert.equal(status.countrySource, "listener IP");

    const searchResponse = await fetch(`${baseUrl}/api/music/search?q=ambient&country=IN`, {
      headers: { Authorization: `Bearer ${GATEWAY_TOKEN}` }
    });
    assert.equal(searchResponse.status, 200);
    const search = await searchResponse.json();
    assert.equal(search.results.length, 1);
    assert.equal(search.results[0].id, "123");
    assert.equal(search.results[0].releaseId, "9123");
    assert.equal(search.results[0].streamUrl, undefined, "search must not expose a reusable stream URL");

    const grantResponse = await fetch(`${baseUrl}/api/music/stream-grant`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${GATEWAY_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ trackId: "123", releaseId: "9123", formatId: "56", country: "IN" })
    });
    assert.equal(grantResponse.status, 200);
    const grant = await grantResponse.json();
    assert.match(grant.streamUrl, /^\/api\/music\/stream\/123\?/);

    const upstreamSearch = calls.find((call) => call.url.hostname === "api.7digital.com");
    assert.equal(upstreamSearch.url.pathname, "/track/search");
    assert.equal(upstreamSearch.url.searchParams.get("usageTypes"), "adsupportedstreaming");
    assert.equal(upstreamSearch.url.searchParams.get("country"), "IN");

    const spoofedCountry = await fetch(`${baseUrl}/api/music/search?q=ambient&country=GB`, {
      headers: { Authorization: `Bearer ${GATEWAY_TOKEN}` }
    });
    assert.equal(spoofedCountry.status, 403);

    const streamUrl = new URL(grant.streamUrl, baseUrl);
    const streamResponse = await fetch(streamUrl, {
      headers: { Range: "bytes=0-4", Origin: "chrome-extension://test-extension" }
    });
    assert.equal(streamResponse.status, 206);
    assert.equal(streamResponse.headers.get("content-type"), "audio/mpeg");
    assert.equal(streamResponse.headers.get("content-range"), "bytes 0-4/20");
    assert.equal(streamResponse.headers.get("access-control-allow-credentials"), "true");
    assert.match(streamResponse.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=None; Partitioned/);
    const playbackCookie = streamResponse.headers.get("set-cookie").split(";")[0];
    assert.equal(await streamResponse.text(), "audio");

    // The signed stream grant is one-use; the HttpOnly, partitioned session cookie permits Range requests.
    const rangeResponse = await fetch(streamUrl, {
      headers: { Range: "bytes=5-9", Origin: "chrome-extension://test-extension", Cookie: playbackCookie }
    });
    assert.equal(rangeResponse.status, 206);
    assert.equal(await rangeResponse.text(), "track");
    const replayResponse = await fetch(streamUrl, {
      headers: { Range: "bytes=0-4", Origin: "chrome-extension://test-extension" }
    });
    assert.equal(replayResponse.status, 403);
    const upstreamStream = calls.find((call) => call.url.hostname === "stream.svc.7digital.net");
    assert.equal(upstreamStream.url.searchParams.get("trackid"), "123");
    assert.equal(upstreamStream.url.searchParams.get("country"), "IN");
    assert.equal(upstreamStream.url.searchParams.get("formatid"), "56");
    assert.ok(upstreamStream.url.searchParams.get("oauth_signature"), "catalogue stream requests must be OAuth-signed server-side");

    // Range requests still need to work after the short bootstrap grant expires.
    now += 61_000;
    const delayedRangeResponse = await fetch(streamUrl, {
      headers: { Range: "bytes=5-9", Origin: "chrome-extension://test-extension", Cookie: playbackCookie }
    });
    assert.equal(delayedRangeResponse.status, 206);
  }, PARTNER_ENV, async () => "IN", { clock: () => now });
});

test("catalogue play logs are validated, OAuth signed, backed up, and idempotent", async () => {
  let logRequest = null;
  let logUpstreamCalls = 0;
  const auditEntries = [];
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.pathname === "/1.2/user/catalogue/log") {
      logUpstreamCalls += 1;
      logRequest = { url, init };
      return jsonResponse({ ok: true });
    }
    throw new Error(`Unexpected upstream request: ${url}`);
  };

  await withServer(fetchImpl, async (baseUrl) => {
    const record = {
      trackId: "123456",
      releaseId: "654321",
      formatId: "56",
      country: "IN",
      dateTimePlayed: new Date().toISOString(),
      totalTimePlayed: 60,
      endReason: "naturalEnd"
    };
    const response = await fetch(`${baseUrl}/api/music/log?country=IN`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${GATEWAY_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        batchId: "batch-unique-12345",
        userId: "pseudonymous-install-id",
        userAgent: "Cendora tests",
        records: [record]
      })
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).submitted, 1);
    assert.ok(logRequest);
    assert.ok(logRequest.url.searchParams.get("oauth_signature"));
    const loggedBody = JSON.parse(logRequest.init.body);
    assert.equal(loggedBody.playLogItem[0].trackId, "123456");
    assert.equal(loggedBody.playLogItem[0].userId, "pseudonymous-install-id");
    assert.equal(loggedBody.playLogItem[0].totalTimePlayed, "60");
    assert.equal(loggedBody.playLogItem[0].endReason, "naturalEnd");
    assert.equal(loggedBody.playLogItem[0].userAgent, "Cendora tests");
    assert.equal(auditEntries[0].status, "pending");
    assert.equal(auditEntries[0].playLogItem[0].trackId, "123456");
    assert.equal(auditEntries[1].status, "acknowledged");

    const duplicateResponse = await fetch(`${baseUrl}/api/music/log?country=IN`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${GATEWAY_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        batchId: "batch-unique-12345",
        userId: "pseudonymous-install-id",
        userAgent: "Cendora tests",
        records: [record]
      })
    });
    assert.equal(duplicateResponse.status, 200);
    assert.equal((await duplicateResponse.json()).duplicate, true);
    assert.equal(logUpstreamCalls, 1, "retrying an acknowledged batch must not duplicate the rights-holder report");

    const invalidResponse = await fetch(`${baseUrl}/api/music/log?country=IN`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${GATEWAY_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        batchId: "batch-invalid-12345",
        userId: "pseudonymous-install-id",
        userAgent: "Cendora tests",
        records: [{ ...record, formatId: "99" }]
      })
    });
    assert.equal(invalidResponse.status, 400);

    const spoofedTerritoryResponse = await fetch(`${baseUrl}/api/music/log?country=GB`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${GATEWAY_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        batchId: "batch-spoofed-country-123",
        userId: "pseudonymous-install-id",
        userAgent: "Cendora tests",
        records: [{ ...record, country: "GB" }]
      })
    });
    assert.equal(spoofedTerritoryResponse.status, 403, "a client cannot choose the reporting territory outside its IP-detected country");
  }, PARTNER_ENV, async () => "IN", { appendAudit: async (entry) => auditEntries.push(entry) });
});

test("OAuth signature includes required consumer and HMAC parameters", () => {
  const signed = makeOAuthSignedUrl("https://api.7digital.com/1.2/user/catalogue/log?country=IN", "consumer", "secret", 1_800_000_000_000);
  assert.equal(signed.searchParams.get("oauth_consumer_key"), "consumer");
  assert.equal(signed.searchParams.get("oauth_signature_method"), "HMAC-SHA1");
  assert.ok(signed.searchParams.get("oauth_signature"));
  assert.equal(signed.searchParams.get("country"), "IN");
  const signedGet = makeOAuthSignedUrl("https://stream.svc.7digital.net/stream/catalogue?country=IN&trackid=1&formatid=56", "consumer", "secret", 1_800_000_000_000, "GET");
  assert.equal(signedGet.searchParams.get("oauth_consumer_key"), "consumer");
  assert.ok(signedGet.searchParams.get("oauth_signature"));
});


test("malformed null play-log records are rejected safely", async () => {
  await withServer(async () => jsonResponse({ ok: true }), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/music/log?country=IN`, {
      method: "POST",
      headers: { Authorization: `Bearer ${GATEWAY_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ batchId: "batch-null-12345", userId: "install", userAgent: "Cendora", records: [null] })
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /JSON object/);
  });
});


test("Apple Music gateway signs origin-bound developer tokens and maps catalogue search results", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const appleEnv = {
    PORT: "0",
    CENDORA_APPLE_TEAM_ID: "TEAMID1234",
    CENDORA_APPLE_KEY_ID: "KEYID12345",
    CENDORA_APPLE_PRIVATE_KEY: privatePem,
    CENDORA_APPLE_STOREFRONT: "IN",
    CENDORA_APPLE_PLAYER_ORIGIN: "https://player.cendora.test",
    CENDORA_APPLE_ALLOWED_ORIGINS: "chrome-extension://abcdefghijklmnopabcdefghijklmnop"
  };
  const calls = [];
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    assert.equal(url.origin, "https://api.music.apple.com");
    assert.equal(url.pathname, "/v1/catalog/in/search");
    assert.equal(init.headers.Origin, "https://player.cendora.test");
    assert.match(init.headers.Authorization, /^Bearer /);
    return jsonResponse({
      results: {
        songs: {
          data: [{
            id: "1234567890",
            type: "songs",
            attributes: {
              name: "Cendora Test Song",
              artistName: "Sample Artist",
              albumName: "Sample Album",
              durationInMillis: 215000,
              url: "https://music.apple.com/in/song/sample/1234567890",
              contentRating: "clean",
              playParams: { id: "1234567890", kind: "song" },
              artwork: { url: "https://is1-ssl.mzstatic.com/image/{w}x{h}bb.jpg" }
            }
          }, {
            id: "1234567891",
            attributes: { name: "Not Playable", isPlayable: false }
          }]
        }
      }
    });
  };

  await withServer(fetchImpl, async (baseUrl) => {
    const statusResponse = await fetch(`${baseUrl}/api/apple/status`, {
      headers: { Origin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop" }
    });
    assert.equal(statusResponse.status, 200);
    const status = await statusResponse.json();
    assert.equal(status.provider, "applemusic");
    assert.equal(status.configured, true);
    assert.equal(status.storefront, "in");

    const pageResponse = await fetch(`${baseUrl}/apple-player`);
    assert.equal(pageResponse.status, 200);
    assert.match(await pageResponse.text(), /Cendora · Apple Music Player/);

    const tokenResponse = await fetch(`${baseUrl}/api/apple/developer-token`, {
      headers: { Origin: "https://player.cendora.test" }
    });
    assert.equal(tokenResponse.status, 200);
    const tokenPayload = await tokenResponse.json();
    const [headerPart, payloadPart, signaturePart] = tokenPayload.developerToken.split(".");
    const signingInput = Buffer.from(`${headerPart}.${payloadPart}`);
    const signature = Buffer.from(signaturePart, "base64url");
    assert.equal(cryptoVerify("sha256", signingInput, { key: publicKey, dsaEncoding: "ieee-p1363" }, signature), true);
    const tokenClaims = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
    assert.equal(tokenClaims.iss, "TEAMID1234");
    assert.deepEqual(tokenClaims.origin, ["https://player.cendora.test"]);
    assert.equal(tokenPayload.expiresIn, 43200);

    const forbiddenToken = await fetch(`${baseUrl}/api/apple/developer-token`, {
      headers: { Origin: "https://attacker.example" }
    });
    assert.equal(forbiddenToken.status, 403);

    const searchResponse = await fetch(`${baseUrl}/api/apple/search?term=cendora&storefront=in&types=songs&limit=20`, {
      headers: { Origin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop" }
    });
    assert.equal(searchResponse.status, 200);
    const search = await searchResponse.json();
    assert.equal(search.count, 1);
    assert.equal(search.tracks[0].appleSongId, "1234567890");
    assert.equal(search.tracks[0].creator, "Sample Artist");
    assert.equal(search.tracks[0].duration, 215);
    assert.equal(search.tracks[0].playable, true);
    assert.match(search.tracks[0].artworkUrl, /300x300bb\.jpg$/);
    assert.equal(calls.length, 1);
  }, appleEnv);
});


test("Apple Music gateway stays unconfigured without an exact HTTPS player origin and extension origin", async () => {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const baseEnv = {
    PORT: "0",
    CENDORA_APPLE_TEAM_ID: "TEAMID1234",
    CENDORA_APPLE_KEY_ID: "KEYID12345",
    CENDORA_APPLE_PRIVATE_KEY: privatePem,
    CENDORA_APPLE_STOREFRONT: "IN"
  };
  await withServer(async () => jsonResponse({}), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/apple/status`);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).configured, false);
  }, baseEnv);
});
