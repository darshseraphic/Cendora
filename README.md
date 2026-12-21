# Cendora

![Cendora extension icon](icons/icon128.png)

**Cendora** is a Chrome extension for music discovery, playback, and Osho discourse listening. It runs in Chrome's side panel and brings supported music catalogues, a compact player, listening queues, random discovery, an Osho discourse library, and appearance controls together in one place.

![Cendora project preview](assets/image.png)

**Current release: 0.8.2 — 21 December 2026**  
[Read the 0.8.2 release notes](RELEASE_NOTES-0.8.2.md) · [View the full changelog](CHANGELOG.md)

Cendora is a proprietary, source-available project by **Darshseraphic**. The source is published so people can inspect and evaluate it. Use of the source and official releases is governed by [`license.txt`](license.txt), not by an open-source licence. Read that file before cloning, installing, or using the project.

## What's included in 0.8.2

- Cendora now opens in Chrome's persistent side panel when its toolbar icon is clicked.
- Osho mode adds English and Hindi discourse catalogues, series browsing, series queues, direct part selection, and previous/next navigation.
- Osho catalogue metadata is cached locally for up to 12 hours and can be refreshed from the series view.
- Osho listening progress is stored in the current Chrome profile. A discourse is marked listened to after at least 90% of its known duration has been accumulated through normal forward playback.
- Osho playback is locked until the user confirms that they already hold written authorization from the relevant rights holder. The confirmation is only an attestation; it does not grant permission.
- The existing Music mode, supported provider adapters, player controls, queue, random discovery, themes, and background playback remain part of the extension.

See [`RELEASE_NOTES-0.8.2.md`](RELEASE_NOTES-0.8.2.md) for the complete release summary and upgrade information.

## Features

### Music mode

- **Unified music search:** Search supported catalogues from one search field.
- **Audius:** Search, discover random tracks, and stream tracks marked by Audius as eligible for API streaming. Track information can include creator attribution and licence links.
- **Jamendo:** Optional catalogue search and streaming. Add your own Jamendo Client ID in **Music sources**. Cendora filters out Creative Commons licences containing the NonCommercial condition and displays available creator/licence information. Jamendo's API terms separately restrict free API use to non-commercial applications; check its current terms before using this provider.
- **Random music:** Build a shuffled listening queue from available Audius results and, when configured, Jamendo results.
- **Playback queue:** Start a selected result, play another queued track directly, and use Previous, Play/Pause, and Next controls. The player attempts to advance automatically when a track ends.
- **Player controls:** Seek, adjust volume, view current-track information, and inspect the queue.
- **Background playback:** Audio is handled by a Chrome offscreen document so it can continue when the side panel is closed.
- **Themes:** System, Light, and Dark appearance modes.

### Osho discourse mode

- Browse English and Hindi discourse series sourced from Internet Archive metadata.
- Select a series and start any part; the remaining parts in that series are added to the queue.
- Jump directly to another part from the discourse list or queue, and use Previous/Next or automatic advancement to move through the series.
- Collapse the discourse list while listening and reopen it with **Select another discourse**.
- Refresh the catalogue manually; cached catalogue metadata is reused for up to 12 hours.
- Keep local listening history, including playback position, duration, accumulated listened time, completion status, and last-listened time. Completion is recorded at 90% of a known duration, based on normal forward playback; large seeks are excluded from the listened-time counter.
- Switch between Music and Osho modes from the side-panel header. Switching back to Music stops and clears the active Osho queue but does not erase Osho listening history.
- Browse the catalogue without playback authorization. Playback remains locked until the user attests that written authorization for the intended streaming use is already held.

**Osho rights notice:** An item being available on Internet Archive does not establish permission to stream it. The authorization checkbox is not a licence, does not verify any document, and does not grant rights. Do not enable or distribute Osho playback unless written authorization from the relevant rights holder covers the exact recordings and intended interactive/on-demand streaming use. Cendora is independent and is not affiliated with or endorsed by OSHO International Foundation, OSHO World, or Internet Archive. See [`README-OSHO.md`](README-OSHO.md) for details.

### Optional gateway integrations

- **Apple Music gateway:** The extension contains an adapter for a separately hosted Cendora gateway. The gateway implementation and Apple developer configuration are not included in this repository. Full catalogue playback requires an eligible Apple Music subscription and must follow Apple's MusicKit requirements.
- **Commercial catalogue gateway:** The extension contains an adapter for a separately hosted partner gateway. It is not a ready-to-use music service. Do not connect or enable it unless you have the necessary written partner rights, approved usage model, territory authorization, and a compatible secure gateway.

Provider availability, playback eligibility, track licences, territories, subscriptions, attribution rules, API rate limits, and provider terms are controlled by the respective providers and rights holders. Cendora's software licence does not grant rights to music recordings or compositions.

## Project website

The project website is in [`docs/`](docs/). It can be published with GitHub Pages by selecting the `docs/` folder on the default branch. See [`docs/WEBSITE_README.md`](docs/WEBSITE_README.md) for deployment and local preview instructions.

## Download the project

Clone the repository using Git:

```bash
git clone https://github.com/darshseraphic/Cendora.git
```

Open the cloned `Cendora` directory. The correct extension folder is the directory that contains `manifest.json` at its top level.

## Install in Google Chrome

Cendora is provided as an unpacked Chrome extension for local installation and evaluation.

1. Clone the repository using the command above, or extract the official release ZIP.
2. Open Google Chrome and visit `chrome://extensions`.
3. Turn on **Developer mode**.
4. Select **Load unpacked**.
5. Choose the `Cendora` directory — the folder containing `manifest.json`.
6. Pin Cendora from Chrome's Extensions menu.
7. Click the Cendora toolbar icon to open the side panel.

The manifest requires **Chrome 116 or later**. Chrome may show permission prompts when an optional gateway is configured; review the requested origin before approving it.

## Use Cendora

### Search and play music

1. Click the Cendora toolbar icon to open its side panel.
2. Enter a song, artist, or genre in the search field.
3. Select **Search**.
4. Choose a playable result to start listening. The selected result becomes the current track and the other returned playable results are placed in the queue.
5. Use the player controls to pause or resume, move to the previous or next track, seek, or change volume.
6. Select any item in the queue to play it immediately.

### Discover random music

Select **Random music** below the player. Cendora requests a discovery pool from Audius and, if configured, Jamendo; it shuffles eligible results and starts a queue. Jamendo is optional and requires a Client ID.

### Configure Jamendo

1. Open **Music sources** in the side panel.
2. Obtain a Client ID through the Jamendo Developer Portal.
3. Paste the Client ID into the Jamendo field and select **Save**.
4. Search again. Jamendo results are included when the API accepts the Client ID and returns tracks that pass Cendora's licence and URL checks.

A Jamendo Client ID is stored in Chrome extension local storage. Do not treat it as a private server secret. Review Jamendo's current API terms and each track's licence before use.

### Browse Osho discourses

1. Select **Osho** in the side-panel header.
2. Choose **English** or **Hindi**.
3. Select a discourse series to view its parts.
4. Confirm that you already hold written streaming authorization from the relevant rights holder before attempting playback. Without that confirmation, playback controls remain locked.
5. Select a part to start it and queue the rest of the series. Use the queue to jump to another part.
6. Reopen the discourse list with **Select another discourse** when it is collapsed.

The catalogue is cached locally for up to 12 hours. Use the refresh control in the series view to request updated metadata. Listening history is stored in the current Chrome profile and is not uploaded to a Cendora server. See [`README-OSHO.md`](README-OSHO.md) for the catalogue source, progress rules, and rights notes.

**Important:** The confirmation checkbox is only an acknowledgement. It does not grant streaming rights or verify that authorization exists. Internet Archive availability is not proof of permission.

### Configure the optional Apple Music gateway

The extension can contact a compatible Cendora gateway that implements the endpoints expected by `providers/appleMusic.js`. This repository does **not** contain that gateway or its hosted player page. To use this integration, independently operate or obtain an authorized compatible HTTPS gateway, configure Apple Music developer credentials securely on the server, and enter the gateway URL and storefront in **Music sources**. The Apple `.p8` private key must remain server-side and must never be placed in this repository or extension package. Full catalogue playback requires the user's eligible Apple Music subscription. Apple's developer terms and MusicKit requirements apply.

### Configure the optional commercial catalogue gateway

The commercial-provider adapter expects a separately operated gateway with the routes described in `providers/massiveMusic.js`. It requires a gateway URL and token and may request Chrome host access for that exact origin. The presence of this adapter is not proof of a licence or partner approval. Do not use it for public or commercial streaming until the applicable partner has approved the exact interactive/on-demand use, territories, reporting, and commercial model in writing.

### Change themes

Use the theme button in the top-right corner to cycle through System, Light, and Dark modes. The selected preference is stored locally.

## How Cendora works

1. **Side-panel UI** (`popup.html`, `popup.css`, `popup.js`) collects search input, displays results, manages settings, and sends player commands.
2. **Provider adapters** in `providers/` call the relevant provider or configured gateway and normalize results into a common track shape.
3. **Manifest V3 service worker** (`service-worker.js`) opens the side panel when the toolbar action is clicked, creates the offscreen audio document, forwards playback commands, and provides a storage bridge for the offscreen document.
4. **Offscreen audio engine** (`offscreen.html`, `offscreen.js`) resolves permitted stream URLs, plays audio, manages the queue, advances tracks, and persists playback state through the service worker.
5. **Chrome local extension storage** keeps user preferences, provider settings, Osho catalogue cache and listening history, authorization attestation, playback state, and queue metadata in the user's Chrome profile.

Cendora does not download a music catalogue into the extension. It requests metadata and audio from the provider or approved gateway when a user searches or plays music. Provider services can receive the user's network address and request information as described in their own policies.

## Project files

```text
Cendora/
├── assets/
│   └── image.png
├── docs/
│   ├── index.html
│   ├── styles.css
│   ├── script.js
│   ├── config.js
│   ├── icons/
│   ├── DESIGN_CREDITS.md
│   └── WEBSITE_README.md
├── icons/
│   ├── icon16.png
│   ├── icon32.png
│   ├── icon48.png
│   └── icon128.png
├── providers/
│   ├── oshoArchive.js
│   ├── audius.js
│   ├── jamendo.js
│   ├── appleMusic.js
│   └── massiveMusic.js
├── tests/
│   ├── providers.test.js
│   ├── osho-archive.test.js
│   ├── osho-ui.test.js
│   ├── side-panel.test.js
│   └── player-engine.test.js
├── manifest.json
├── popup.html
├── popup.css
├── popup.js
├── service-worker.js
├── offscreen.html
├── offscreen.js
├── package.json
├── README.md
├── README-OSHO.md
├── RELEASE_NOTES-0.8.2.md
├── CHANGELOG.md
├── CONTRIBUTING.md
├── SECURITY.md
├── privacy-policy.html
└── license.txt
```

### Main files

| File or folder | Purpose |
|---|---|
| `manifest.json` | Chrome Manifest V3 metadata, side-panel entry point, icons, permissions, host permissions, and service-worker configuration. |
| `popup.html` | Side-panel structure and controls: Music/Osho mode, search, Music sources, player, queue, and theme controls. |
| `popup.css` | Side-panel layout, typography, monochrome themes, responsive behavior, and interaction states. |
| `popup.js` | Side-panel behavior, search orchestration, provider settings, Osho catalogue UI, results rendering, local history, and player commands. |
| `service-worker.js` | Manifest V3 background service worker; opens the side panel from the toolbar action, creates the offscreen document, forwards player commands, and provides the offscreen storage bridge. |
| `offscreen.html` and `offscreen.js` | Offscreen audio document and player engine for stream resolution, playback, queue navigation, persistence, and commercial-gateway usage reporting. |
| `providers/oshoArchive.js` | Internet Archive metadata pagination, English/Hindi Osho series grouping, and safe archive MP3 URL construction. |
| `providers/audius.js` | Audius search, random discovery, track normalization, eligibility checks, and stream URL construction. |
| `providers/jamendo.js` | Jamendo search and random discovery, Client ID handling, Creative Commons licence checks, and audio URL validation. |
| `providers/appleMusic.js` | Client-side adapter for a separately hosted Apple Music gateway. |
| `providers/massiveMusic.js` | Client-side adapter for a separately hosted commercial music gateway, including gateway and territory checks. |
| `icons/` and `assets/` | Extension icons and the project preview image used by the README. |
| `tests/` | Automated tests for provider adapters, Osho catalogue and UI behavior, side-panel configuration, and playback-engine behavior. |
| `package.json` | Private Node.js project metadata and the `npm test` script; this is not an npm package for publication. |
| `README-OSHO.md` | Detailed Osho catalogue, playback authorization, and listening-history reference. |
| `RELEASE_NOTES-0.8.2.md` | User-facing summary of the 0.8.2 release. |
| `CHANGELOG.md` | Release history for the Cendora project. |
| `privacy-policy.html` | Privacy policy describing local storage and requests to music providers, Internet Archive, and gateways. Host it at a stable public HTTPS URL before submitting to the Chrome Web Store. |
| `CONTRIBUTING.md` and `SECURITY.md` | Contribution guidance and security design, permissions, data handling, and vulnerability-reporting instructions. |
| `license.txt` | Proprietary Cendora Source-Available License. |

## Run the tests

The test suite uses Node.js built-in test tooling. Install **Node.js 20 or later**, then run:

```bash
npm test
```

The 0.8.2 test suite contains 25 automated tests. Tests use controlled test doubles and do not prove that live third-party APIs, credentials, gateways, or audio streams are available. Live provider behavior must be tested separately.

## Privacy and security

Cendora stores extension settings and playback metadata locally in the Chrome profile. Osho catalogue metadata, language and series selection, listening history, and playback authorization attestation are also stored locally. Catalogue and playback requests go directly to Internet Archive; Osho listening history is not uploaded to a Cendora server.

Search terms and playback requests are sent to the provider(s) needed for the feature being used. This release does not include Cendora analytics or advertising. Read [`privacy-policy.html`](privacy-policy.html) and [`SECURITY.md`](SECURITY.md) for further details.

Review each optional gateway URL and permission prompt before connecting. Never place Apple private keys, partner operator credentials, or other server secrets in the extension. Treat any gateway token entered into the extension as sensitive because it is stored in local extension storage.

## Licensing and third-party services

Cendora's code is proprietary and source-available under [`license.txt`](license.txt). It is not MIT, GPL, or an open-source licence. The licence permits personal, non-commercial evaluation and use of an official unmodified release, subject to its conditions. It does not grant general rights to copy, modify, redistribute, resell, or commercially exploit the software.

Cendora is not affiliated with or endorsed by Audius, Jamendo, Apple, MassiveMusic, Google, OSHO International Foundation, OSHO World, or Internet Archive. Those names and services belong to their respective owners. Music rights and provider/API terms are separate from the Cendora software licence:

- **Audius:** Review the [Audius Open Music License](https://audius.org/open-music-license.pdf), creator-specific licence information, and [Audius API documentation](https://docs.audius.co/api/).
- **Jamendo:** Review the [Jamendo API terms](https://devportal.jamendo.com/api_terms_of_use), [developer portal](https://devportal.jamendo.com/), and each track's specific Creative Commons licence.
- **Apple Music:** Review [Apple MusicKit](https://developer.apple.com/musickit/) and Apple's developer/program terms. A user subscription may be required for full playback.
- **Commercial gateway:** Use only with explicit written rights and a compliant partner agreement for the exact use case and territory.
- **Osho recordings:** Internet Archive availability does not establish streaming permission. Obtain and retain the relevant rights holder's written authorization for the exact recordings and intended use before enabling playback.

The software licence does not grant copyright permission for any music or discourse recording. Users are responsible for following each provider's current terms and the rights attached to the content they access.

## Contact

For project, contribution, or permission enquiries, contact **Darshseraphic** at [Darsh.seraphic@gmail.com](mailto:Darsh.seraphic@gmail.com).
