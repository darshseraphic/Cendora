# Cendora Music Gateway — Phase 2 + Phase 3

Node.js 20.6+ gateway for Cendora. It holds partner credentials server-side and hosts the Apple MusicKit Web player page.

## Phase 3: Apple MusicKit

The Apple integration supports Apple Music catalogue search and a separate hosted MusicKit Web playback page:

- `GET /api/apple/status` — validates the Apple configuration and test-signs a token to check that the key is readable and usable.
- `GET /api/apple/search?term=...&storefront=in&types=songs&limit=20` — searches Apple Music's catalogue and returns playable song metadata, artwork and links.
- `GET /api/apple/developer-token` — returns a short-lived, origin-bound ES256 developer token only to the configured HTTPS player origin.
- `GET /apple-player` — serves the Cendora MusicKit Web player.
- `GET /apple-player.js` and `/apple-player.css` — serve the local Cendora player assets.

### Apple environment

Set these variables in `.env`:

```dotenv
CENDORA_APPLE_TEAM_ID=YOUR10CHARTEAM
CENDORA_APPLE_KEY_ID=YOUR10CHARKEY
CENDORA_APPLE_PRIVATE_KEY_PATH=./secrets/AuthKey_YOUR10CHARKEY.p8
CENDORA_APPLE_STOREFRONT=IN
CENDORA_APPLE_PLAYER_ORIGIN=https://music-gateway.yourdomain.example
CENDORA_APPLE_ALLOWED_ORIGINS=chrome-extension://YOUR_EXTENSION_ID
```

Keep the Apple `.p8` key on the server. The gateway creates short-lived signed developer tokens; it never returns the private key. The player origin must be an exact HTTPS origin, and at least one exact `chrome-extension://...` origin must be allow-listed. Wildcard CORS is rejected for Apple setup.

Create the Media ID and Media Services private key with MusicKit enabled using Apple's official instructions: https://developer.apple.com/help/account/capabilities/create-a-media-identifier-and-private-key/ . Then deploy this gateway and its `public/` folder over HTTPS. Set the exact origin hosting `/apple-player`, and add the extension ID shown in `chrome://extensions` to the allow-list.

The hosted page loads Apple-hosted MusicKit JS and uses Apple's authorization and playback mechanisms. This script is not included in or injected into the Manifest V3 extension. The extension opens the player page in a tab because Apple MusicKit controls the protected subscription playback. Apple playback has its own queue and transport controls; it is not merged into Cendora's Audius/Jamendo offscreen queue.

Full Apple Music catalogue playback requires the listener to authorize an eligible Apple Music subscription. Catalogue results can still be returned independently of whether the listener is entitled to play them; Apple remains authoritative at authorization/play time.

## Phase 2: MassiveMusic (disabled by default)

The existing MassiveMusic (formerly 7digital) adapter remains behind explicit approval gates. It is integration scaffolding, not a music licence. Do not turn on the partner flags until MassiveMusic confirms in writing that the contract covers Cendora's exact interactive/on-demand user experience, territories, catalogue format, usage type, platform, and reporting model.

The current partner adapter:

- Searches the partner catalogue server-side and returns metadata only.
- Checks approved usage type, format, territory and recent search results before stream access.
- Signs upstream requests with OAuth 1.0 HMAC-SHA1 on the server.
- Proxies byte-range requests for playback and writes play-log audit backups.
- Uses an operator bearer token suitable only for a controlled private pilot; it is not safe to distribute a shared token with a public extension.

Before public launch, the partner flow still needs approval for the use case, proper per-user authentication and scoped credentials, buffering-policy confirmation and enforcement, security testing, partner reporting validation and final application approval. The sample `.env` keeps all MassiveMusic gates disabled.

## Run locally

Requires Node.js 20.6 or newer.

```bash
cp .env.example .env
npm test
npm start
```

The default environment does not enable MassiveMusic. Apple Music reports `configured: false` until all Apple settings are valid. A public deployment must use HTTPS; localhost is for development only.

## Security notes

- Never commit `.env`, `.p8` keys, partner consumer secrets, gateway bearer tokens, stream-signing secrets or play-log backups.
- Use exact CORS origins. No wildcard origin is supported for Apple Music configuration.
- Use HTTPS in production and restrict private-key file permissions at the operating-system level.
- Protect the gateway from abusive public access with rate limits, monitoring, and a suitable deployment/WAF configuration.
- Apple Music authentication occurs through MusicKit. Cendora must not request or store Apple ID passwords.
- MusicKit's Apple-hosted script is loaded from the regular gateway webpage; it is not remotely loaded into the Chrome extension's Manifest V3 code.
- Play logs are pseudonymous usage data. Publish an appropriate privacy notice, purpose, retention policy and security controls before enabling partner reporting.

## Tests

```bash
npm test
```

Tests use mocked partner and Apple API responses plus generated local test keys. They do not confirm live provider credentials, account entitlements, rights agreements, or live music playback.
