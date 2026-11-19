# Cendora

![alt text](icons/icon128.png)

**Cendora** is a Chrome extension for discovering and listening to music from supported music catalogues. It brings music search, a compact player, a playback queue, random discovery, and theme controls into one browser popup.

![alt text](assets/image.png)

Cendora is a proprietary, source-available project by **Darshseraphic**. The source is published so people can inspect and evaluate it. Use of the source and official releases is governed by [`license.txt`](license.txt), not by an open-source licence. Read that file before cloning, installing, or using the project.

## Project website

The project website is in [`docs/`](docs/). It can be published with GitHub Pages by selecting the `docs/` folder on the default branch. See [`docs/WEBSITE_README.md`](docs/WEBSITE_README.md) for deployment and local preview instructions.

## Features

- **Music search:** Search supported catalogues from one search field.
- **Audius:** Search, discover random tracks, and stream tracks marked by Audius as eligible for API streaming. Track information can include creator attribution and licence links.
- **Jamendo:** Optional catalogue search and streaming. Add your own Jamendo Client ID in **Music sources**. Cendora filters out Creative Commons licences containing the NonCommercial condition and displays the available creator/licence information. Jamendo's API terms separately restrict free API use to non-commercial applications; check its current terms before using this provider.
- **Random music:** Build a shuffled listening queue from the available Audius and, when configured, Jamendo results.
- **Playback queue:** Start a selected result, play another queued track directly, and use Previous, Play/Pause, and Next controls. The player attempts to advance automatically when a track ends.
- **Background playback:** Audio playback is handled by a Chrome offscreen document so it can continue after the popup closes.
- **Player controls:** Seek, adjust volume, view current track information, and inspect the queue.
- **Themes:** System, Light, and Dark appearance modes.
- **Optional Apple Music gateway connection:** The extension contains an adapter for a separately hosted Cendora gateway. A gateway implementation and Apple developer configuration are not included in this repository. Full catalogue playback requires an eligible Apple Music subscription and must follow Apple's MusicKit requirements.
- **Optional commercial catalogue gateway:** The extension contains an adapter for a separately hosted partner gateway. It is not a ready-to-use music service. Do not connect or enable it unless you have the necessary written partner rights, approved usage model, territory authorization, and a compatible secure gateway.

Provider availability, playback eligibility, track licences, territories, subscriptions, attribution rules, API rate limits, and provider terms are controlled by the respective providers and rights holders. Cendora's software licence does not grant rights to music recordings or compositions.

## Download the project

Clone the repository using Git:

```bash
git clone https://github.com/darshseraphic/Cendora.git
```

Then open the cloned `Cendora` directory. The correct extension folder is the directory that contains `manifest.json` at its top level.

## Install in Google Chrome

Cendora is provided as an unpacked Chrome extension for local installation and evaluation.

1. Clone the repository using the command above.
2. Open Google Chrome and visit `chrome://extensions`.
3. Turn on **Developer mode**.
4. Select **Load unpacked**.
5. Choose the cloned `Cendora` directory — the folder containing `manifest.json`.
6. Pin Cendora from Chrome's Extensions menu if you want quick access from the toolbar.
7. Select the Cendora icon to open the player.

The manifest requires Chrome 116 or later. Chrome may show permission prompts when an optional gateway is configured; review the requested origin before approving it.

## Use Cendora

### Search and play

1. Open the Cendora popup.
2. Enter a song, artist, or genre in the search field.
3. Select **Search**.
4. Choose a playable result to start listening. The selected result becomes the current track and the other returned playable results are placed in the queue.
5. Use the player controls to pause/resume, move to the previous or next track, seek, or change volume.
6. Select any item in the queue to play it immediately rather than waiting for the current track to finish.

### Random music

Select **Random music** below the player. Cendora requests a discovery pool from Audius and, if configured, Jamendo; it shuffles the eligible results and starts a queue. Jamendo is optional and requires a Client ID.

### Configure Jamendo

1. Open **Music sources** in the popup.
2. Obtain a Client ID through the Jamendo Developer Portal.
3. Paste the Client ID into the Jamendo field and select **Save**.
4. Search again. Jamendo results are included when the API accepts the Client ID and returns tracks passing Cendora's licence and URL checks.

A Jamendo Client ID is stored in Chrome extension local storage. Do not treat it as a private server secret. Review Jamendo's current API terms and each track's licence before use.

### Optional Apple Music gateway

The extension can contact a compatible Cendora gateway that implements the endpoints expected by `providers/appleMusic.js`. This repository does **not** contain that gateway or its hosted player page. To use this integration, you must independently operate or obtain an authorized compatible HTTPS gateway, configure its Apple Music developer credentials securely on the server, and enter its URL and storefront in **Music sources**. The Apple `.p8` private key must remain server-side and must never be placed in this repository or extension package. Full catalogue playback requires the user's eligible Apple Music subscription. Apple's developer terms and MusicKit requirements apply.

### Optional commercial catalogue gateway

The commercial-provider adapter expects a separately operated gateway with the routes described in `providers/massiveMusic.js`. It requires a gateway URL and token and may request Chrome host access for that exact origin. The presence of this adapter is not proof of a licence or partner approval. Do not use it for public or commercial streaming until the applicable partner has approved the exact interactive/on-demand use, territories, reporting, and commercial model in writing.

### Themes

Use the theme button in the top-right corner to cycle through System, Light, and Dark modes. The selected preference is stored locally.

## How Cendora works

At a high level:

1. **Popup UI** (`popup.html`, `popup.css`, `popup.js`) collects search input, displays results, manages settings, and sends player commands.
2. **Provider adapters** in `providers/` call each configured provider or gateway and normalize results into a common track shape.
3. **Manifest V3 service worker** (`service-worker.js`) creates the offscreen audio document and forwards playback commands. It also proxies storage operations for the offscreen document.
4. **Offscreen audio engine** (`offscreen.html`, `offscreen.js`) resolves permitted stream URLs, plays audio, manages the queue, advances tracks, and persists playback state through the service worker.
5. **Chrome local extension storage** keeps user preferences, provider settings, playback state, and queue metadata in the user's Chrome profile.

Cendora does not download a music catalogue into the extension. It requests metadata and audio from the provider or approved gateway when a user searches or plays music. Provider services can receive the user's network address and request information as described in their own policies.

## Project files

```text
Cendora/
├── manifest.json
├── popup.html
├── popup.css
├── popup.js
├── service-worker.js
├── offscreen.html
├── offscreen.js
├── providers/
│   ├── audius.js
│   ├── jamendo.js
│   ├── appleMusic.js
│   └── massiveMusic.js
├── icons/
│   ├── icon16.png
│   ├── icon32.png
│   ├── icon48.png
│   └── icon128.png
├── tests/
│   ├── providers.test.js
│   └── player-engine.test.js
├── package.json
├── privacy-policy.html
├── README.md
├── CONTRIBUTING.md
├── SECURITY.md
├── CHANGELOG.md
└── license.txt
```

### What each file does

| File or folder | Purpose |
|---|---|
| `manifest.json` | Chrome Manifest V3 metadata, extension entry points, icons, permissions, host permissions, and service-worker configuration. |
| `popup.html` | Popup structure and controls: search, Music sources, player, queue, and theme control. |
| `popup.css` | Popup layout, typography, monochrome themes, responsive behavior, and interaction states. |
| `popup.js` | UI behavior, search orchestration, provider settings, results rendering, queue display, and commands sent to the service worker. |
| `service-worker.js` | Manifest V3 background service worker; creates the offscreen document, forwards player commands, and provides the offscreen storage bridge. |
| `offscreen.html` | Minimal document hosting the audio element and the offscreen player module. |
| `offscreen.js` | Audio engine, stream resolution, playback state, queue handling, track transitions, volume/seek handling, and usage reporting for an explicitly configured commercial gateway. |
| `providers/audius.js` | Audius search, random discovery, track normalization, eligibility checks, and stream URL construction. |
| `providers/jamendo.js` | Jamendo API search and random discovery, Client ID handling, Creative Commons licence checks, and audio URL validation. |
| `providers/appleMusic.js` | Client-side adapter for a separately hosted Apple Music gateway: status checks, catalogue search, and construction of a hosted player URL. |
| `providers/massiveMusic.js` | Client-side adapter for a separately hosted commercial music gateway: gateway validation, territory/status checks, catalogue search, and track normalization. |
| `icons/` | Toolbar and extension icons at the sizes required by Chrome. |
| `tests/providers.test.js` | Automated tests for provider adapters, URL handling, provider response mapping, and input validation. |
| `tests/player-engine.test.js` | Automated tests for playback engine behavior, queue navigation, state persistence, and error handling using test doubles. |
| `package.json` | Node.js project metadata and the `npm test` script. It is private and is not an npm package for publication. |
| `privacy-policy.html` | Privacy policy describing local storage and requests to music providers/gateways. Host it at a stable public HTTPS URL before submitting to the Chrome Web Store. |
| `README.md` | Project overview, installation, feature guide, architecture, and file reference. |
| `CONTRIBUTING.md` | How to report issues and suggest improvements within the proprietary source-available licence. |
| `SECURITY.md` | Security design, permissions, data handling, and vulnerability-reporting instructions. |
| `CHANGELOG.md` | Release history for the public Cendora project. |
| `license.txt` | The proprietary Cendora Source-Available License. It replaces the previous generic licence notice for this project release. |

## Run the tests

The test suite uses Node.js built-in test tooling. Install Node.js 20 or later, then run:

```bash
npm test
```

Tests use controlled test doubles and do not prove that live third-party APIs, credentials, gateways, or audio streams are available. Live provider behavior must be tested separately.

## Privacy and security

Read [`privacy-policy.html`](privacy-policy.html) and [`SECURITY.md`](SECURITY.md). Cendora stores extension settings and playback metadata locally in the Chrome profile. Search terms and playback requests are sent to the provider(s) needed for the feature you use. The extension does not include Cendora analytics or advertising in this release.

Review each optional gateway URL and permission prompt before connecting. Never place Apple private keys, partner operator credentials, or other server secrets in the extension. Treat any gateway token entered into the extension as sensitive because it is stored in local extension storage.

## Licensing and third-party services

Cendora's code is proprietary and source-available under [`license.txt`](license.txt). It is not MIT, GPL, or an open-source licence. The licence permits personal, non-commercial evaluation and use of an official unmodified release, subject to its conditions. It does not grant general rights to copy, modify, redistribute, resell, or commercially exploit the software.

Cendora is not affiliated with or endorsed by Audius, Jamendo, Apple, MassiveMusic, Google, or GitHub. Those names and services belong to their respective owners. Music rights and provider/API terms are separate from the Cendora software licence:

- Audius: review the [Audius Open Music License](https://audius.org/open-music-license.pdf), creator-specific licence information, and [Audius API documentation](https://docs.audius.co/api/).
- Jamendo: review the [Jamendo API terms](https://devportal.jamendo.com/api_terms_of_use), [developer portal](https://devportal.jamendo.com/), and each track's specific Creative Commons licence.
- Apple Music: review [Apple MusicKit](https://developer.apple.com/musickit/) and Apple's developer/program terms. A user subscription may be required for full playback.
- Commercial gateway: use only with explicit written rights and a compliant partner agreement for the exact use case and territory.

The software licence does not grant copyright permission for any music. Users are responsible for following each provider's current terms and the rights attached to the content they access.

## Contact

For project, contribution, or permission enquiries, contact **Darshseraphic** at [Darsh.seraphic@gmail.com](mailto:Darsh.seraphic@gmail.com).
