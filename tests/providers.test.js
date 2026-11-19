import test from "node:test";
import assert from "node:assert/strict";
import { searchAudius, getRandomAudiusTracks, buildAudiusStreamUrl, buildAudiusStreamUrls } from "../providers/audius.js";
import { searchJamendo, getRandomJamendoTracks } from "../providers/jamendo.js";
import { checkAppleGateway, searchAppleCatalog, buildApplePlayerUrl, normalizeAppleGatewayUrl } from "../providers/appleMusic.js";

const originalFetch = globalThis.fetch;

test.afterEach(() => {
  globalThis.fetch = originalFetch;
});

function response(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" }
  });
}

function audiusTrack(id, extras = {}) {
  return {
    id: String(id),
    title: `Track ${id}`,
    duration: 181,
    is_streamable: true,
    is_available: true,
    is_stream_gated: false,
    user: { name: `Artist ${id}`, handle: `artist${id}` },
    permalink: `https://audius.co/artist${id}/track-${id}`,
    artwork: { _150x150: `https://creatornode.audius.co/art-${id}.jpg` },
    ...extras
  };
}

function jamendoTrack(id, licence = "https://creativecommons.org/licenses/by/4.0/") {
  return {
    id: String(id),
    name: `Jamendo Track ${id}`,
    artist_name: `Jamendo Artist ${id}`,
    duration: 203,
    audio: `https://prod-1.storage.jamendo.com/?trackid=${id}&format=mp32`,
    album_image: `https://usercontent.jamendo.com?type=album&id=${id}`,
    license_ccurl: licence,
    shareurl: `https://www.jamendo.com/track/${id}`
  };
}

test("Audius search excludes unavailable, gated and API-disabled tracks", async () => {
  let requestedUrl = "";
  globalThis.fetch = async (url) => {
    requestedUrl = String(url);
    return response({
      status: "success",
      data: [
        audiusTrack(1, { copyright_line: "© Artist 1" }),
        audiusTrack(2, { is_streamable: false }),
        audiusTrack(3, { is_stream_gated: true }),
        audiusTrack(4, { is_available: false }),
        audiusTrack(5, { is_unlisted: true }),
        audiusTrack(6, { is_delete: true })
      ]
    });
  };

  const tracks = await searchAudius("ambient music");
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].id, "audius:1");
  assert.equal(tracks[0].licenceLabel, "Audius Open Music License");
  assert.match(tracks[0].licenceUrl, /open-music-license\.pdf$/);
  assert.equal(tracks[0].copyrightNotice, "© Artist 1");
  assert.match(requestedUrl, /tracks\/search/);
  assert.match(requestedUrl, /query=ambient\+music/);
});

test("Audius stream URL resolves through the official stream endpoint", () => {
  const url = new URL(buildAudiusStreamUrl({ providerTrackId: "abc-123" }));
  assert.equal(url.origin, "https://api.audius.co");
  assert.equal(url.pathname, "/v1/tracks/abc-123/stream");
  assert.equal(url.searchParams.get("app_name"), "Cendora");
});

test("Audius stream URLs include a secondary discovery-node fallback", () => {
  const urls = buildAudiusStreamUrls({ providerTrackId: "abc-123" }).map((value) => new URL(value));
  assert.equal(urls.length, 2);
  assert.equal(urls[0].hostname, "api.audius.co");
  assert.equal(urls[1].hostname, "discoveryprovider.audius.co");
  for (const url of urls) {
    assert.equal(url.pathname, "/v1/tracks/abc-123/stream");
    assert.equal(url.searchParams.get("app_name"), "Cendora");
  }
});

test("Audius random discovery deduplicates tracks from feeling-lucky and trending", async () => {
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/tracks/feeling-lucky")) {
      return response({ status: "success", data: [audiusTrack(1), audiusTrack(2)] });
    }
    return response({ status: "success", data: [audiusTrack(2), audiusTrack(3)] });
  };

  const tracks = await getRandomAudiusTracks();
  assert.equal(tracks.length, 3);
  assert.deepEqual(new Set(tracks.map((track) => track.id)), new Set(["audius:1", "audius:2", "audius:3"]));
});

test("Jamendo maps real stream URLs and excludes NC or unlicensed results", async () => {
  let requestedUrl = "";
  globalThis.fetch = async (input) => {
    requestedUrl = String(input);
    return response({
      headers: { status: "success", code: 0 },
      results: [
        jamendoTrack(11, "http://creativecommons.org/licenses/by/4.0/"),
        jamendoTrack(12, "https://creativecommons.org/licenses/by-nc-nd/4.0/"),
        { ...jamendoTrack(13), license_ccurl: "https://example.com/license" },
        { ...jamendoTrack(14), audio: "javascript:alert(1)" }
      ]
    });
  };

  const tracks = await searchJamendo("calm piano", "test-client-id");
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].id, "jamendo:11");
  assert.equal(tracks[0].streamUrl.startsWith("https://prod-1.storage.jamendo.com/"), true);
  assert.equal(tracks[0].licenceLabel, "CC BY 4.0");
  assert.match(tracks[0].licenceUrl, /^https:\/\/creativecommons\.org\//);
  assert.match(requestedUrl, /ccnc=false/);
  assert.match(requestedUrl, /include=licenses/);
  assert.match(requestedUrl, /search=calm\+piano/);
});

test("Jamendo returns no tracks when no per-user Client ID is configured", async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; return response({ results: [] }); };
  assert.deepEqual(await searchJamendo("test", ""), []);
  assert.deepEqual(await getRandomJamendoTracks(""), []);
  assert.equal(called, false);
});

test("Jamendo random discovery returns only allowed Creative Commons tracks", async () => {
  globalThis.fetch = async () => response({
    headers: { status: "success", code: 0 },
    results: [jamendoTrack(21), jamendoTrack(22, "https://creativecommons.org/licenses/by-nc/4.0/")]
  });

  const tracks = await getRandomJamendoTracks("client-id");
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].id, "jamendo:21");
});

import {
  checkCommercialGateway,
  normalizeCountryCode,
  normalizeGatewayUrl,
  searchCommercialCatalogue
} from "../providers/massiveMusic.js";

test("commercial gateway URL and territory validation reject unsafe input", () => {
  assert.equal(normalizeGatewayUrl("https://music.example.test/"), "https://music.example.test");
  assert.equal(normalizeCountryCode("in"), "IN");
  assert.throws(() => normalizeGatewayUrl("http://music.example.test"), /HTTPS/);
  assert.throws(() => normalizeGatewayUrl("https://user:pass@music.example.test"), /must not contain credentials/);
  assert.throws(() => normalizeCountryCode("India"), /two-letter ISO/);
});

test("commercial gateway connection validates the bearer token and enabled territory", async () => {
  let requested = null;
  globalThis.fetch = async (input, init) => {
    requested = { url: new URL(String(input)), init };
    return response({
      configured: true,
      partnerApproved: true,
      commercialStreamingEnabled: true,
      countries: ["IN", "GB"],
      country: "IN"
    });
  };

  const status = await checkCommercialGateway("https://music.example.test", "gateway-token");
  assert.equal(status.reachable, true);
  assert.equal(status.enabled, true);
  assert.equal(status.country, "IN");
  assert.equal(requested.url.pathname, "/api/music/status");
  assert.equal(requested.url.searchParams.get("country"), null);
  assert.equal(requested.init.headers.Authorization, "Bearer gateway-token");
  await assert.rejects(() => checkCommercialGateway("https://music.example.test", ""), /access token/);
});

test("commercial catalogue search maps metadata only and preserves explicit-content flags", async () => {
  globalThis.fetch = async () => response({
    results: [
      {
        id: 123,
        releaseId: 456,
        formatId: 56,
        title: "Licensed Test Song",
        duration: 199,
        artist: { name: "Test Artist" },
        label: { name: "Test Label" },
        licensor: { name: "Test Licensor" },
        artworkUrl: "https://images.7static.com/cover.jpg",
        explicitContent: true
      },
      {
        id: 124,
        releaseId: 456,
        formatId: 56,
        title: "Untrusted URL",
        streamUrl: "https://attacker.example/stream.mp3"
      }
    ]
  });

  const tracks = await searchCommercialCatalogue("https://music.example.test", "IN", "test song", "gateway-token");
  assert.equal(tracks.length, 2);
  assert.equal(tracks[0].id, "massivemusic:123");
  assert.equal(tracks[0].provider, "massivemusic");
  assert.equal(tracks[0].streamUrl, "");
  assert.equal(tracks[0].gatewayBaseUrl, "https://music.example.test");
  assert.equal(tracks[0].licenceLabel, "Partner-authorised catalogue stream");
  assert.equal(tracks[0].copyrightNotice, "Label: Test Label · Licensor: Test Licensor");
  assert.equal(tracks[0].artworkUrl, "https://images.7static.com/cover.jpg");
});


test("Apple Music provider checks the Cendora gateway, maps catalogue tracks, and builds a player queue URL", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    calls.push(url);
    if (url.pathname === "/api/apple/status") {
      return response({ configured: true, storefront: "in", playerUrl: "/apple-player" });
    }
    assert.equal(url.pathname, "/api/apple/search");
    return response({ tracks: [{
      appleSongId: "1234567890",
      title: "Test Song",
      creator: "Test Artist",
      album: "Test Album",
      duration: 180,
      artworkUrl: "https://example.test/art.jpg",
      permalink: "https://music.apple.com/in/song/test/1234567890",
      licenceLabel: "Apple Music · subscription required",
      playable: true
    }, {
      appleSongId: "9876543210",
      title: "Second Test Song",
      creator: "Second Artist",
      album: "Second Album",
      duration: 201,
      artworkUrl: "https://example.test/second-art.jpg",
      playable: true
    }] });
  };
  try {
    const status = await checkAppleGateway("https://gateway.cendora.test");
    assert.equal(status.configured, true);
    assert.equal(status.playerUrl, "https://gateway.cendora.test/apple-player");
    const tracks = await searchAppleCatalog("https://gateway.cendora.test", "test song", "in");
    assert.equal(tracks.length, 2);
    assert.equal(tracks[0].provider, "applemusic");
    assert.equal(tracks[0].id, "apple:1234567890");
    assert.equal(tracks[0].playable, true);
    const playerUrl = new URL(buildApplePlayerUrl("https://gateway.cendora.test", tracks, "in"));
    assert.equal(playerUrl.pathname, "/apple-player");
    assert.equal(playerUrl.searchParams.get("storefront"), "in");
    assert.equal(playerUrl.searchParams.get("queue"), "1234567890,9876543210");
    const queueMetadata = JSON.parse(playerUrl.searchParams.get("queueData"));
    assert.equal(queueMetadata[0].title, "Test Song");
    assert.equal(queueMetadata[1].creator, "Second Artist");
    assert.throws(() => normalizeAppleGatewayUrl("http://gateway.cendora.test"), /HTTPS/);
    assert.throws(() => normalizeAppleGatewayUrl("https://gateway.cendora.test/subpath"), /origin-only/);
    assert.equal(calls.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
