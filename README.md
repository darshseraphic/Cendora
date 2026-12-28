![icons/icon128.png](icons/icon128.png)

## Cendora - An music player to dicover niche artists



<p align="center">
  <strong>Music discovery, thoughtful listening, and an Osho discourse library — right in Chrome's side panel.</strong>
  <br>
  <sub>Chrome Manifest V3 · Version 0.8.4 · Chrome 116+</sub>
</p>

<p align="center">
  <img src="assets/image.png" alt="Cendora music-player visual concept from the project assets" width="100%">
  <br>
  <sub>Visual concept included with the project assets. The current extension opens in Chrome's docked side panel.</sub>
</p>

Cendora is a Chrome extension for discovering and playing music without leaving the page you're working on. It opens as a native, resizable Chrome side panel rather than a floating toolbar popup. Alongside its music player, Cendora includes a separate English and Hindi Osho discourse library.

## What Cendora does

- Search music across the providers you have configured, with Audius ready to use and Jamendo available after you add a Client ID.
- Play supported tracks in a queue with playback controls, seeking, volume, and automatic advancement.
- Keep music playing when the side panel is closed through a Chrome offscreen audio document.
- Create a shuffled music mix from Audius and, when configured, Jamendo.
- Connect optional Apple Music and commercial-catalogue gateways for providers that require separately hosted services and credentials.
- Browse English and Hindi Osho discourse series, select a discourse, and continue through its series queue when the required written streaming authorization is held.
- Keep theme preferences, player state, catalogue cache, and Osho listening progress in the current Chrome profile.

## Music mode

Music mode combines search, discovery, playback, and queue management in one panel. Search results from enabled providers are brought together in Cendora, so you can compare available tracks and start a listening queue from a result.

### Music sources

| Source | What it provides | Setup |
| --- | --- | --- |
| **Audius** | Music search, eligible-track playback, and random discovery. Cendora only includes tracks that Audius explicitly marks as API-streamable, available, and not gated/private. | Ready to use; no Client ID is required by Cendora. Track availability and creator streaming settings are controlled by Audius. |
| **Jamendo** | Search and playback for tracks with supported Creative Commons licensing. Results with a NonCommercial restriction are excluded by the adapter. Artist and licence information is shown with tracks. | Add your own Jamendo developer Client ID under **Music sources**. See the [Jamendo Developer Portal](https://devportal.jamendo.com/). |
| **Apple Music** | Apple Music catalogue search. Playback opens a separate Cendora MusicKit Web player page, where Apple manages protected subscription playback. | Optional. Requires a separately deployed Cendora gateway, Apple Music developer configuration, and an eligible Apple Music subscription for full playback. See [`partner-gateway/README.md`](partner-gateway/README.md). |
| **Commercial catalogue (MassiveMusic)** | An optional partner-catalogue integration with server-side search, playback, and usage reporting through the gateway. | Optional and disabled until the gateway, credentials, territory, and partner approval requirements are satisfied. It is integration infrastructure, not a music licence. Read the compliance notes in [`partner-gateway/README.md`](partner-gateway/README.md) before enabling it. |

Audius and Jamendo tracks play through Cendora's in-panel player. Apple Music uses its own hosted MusicKit player and queue; its playback is not merged into the in-panel queue. The commercial catalogue is available only when its configured gateway reports that access is enabled for the listener's verified territory.

### Player and queue controls

The in-panel player provides:

- Play and pause, Previous, and Next controls.
- A seek bar and volume control.
- Track artwork, title, creator, and provider information where supplied.
- Track licence or attribution links when the provider supplies them.
- A listening queue with automatic advancement and direct selection of queued Osho discourses.
- A Random music action that shuffles a mix from Audius and, when configured, Jamendo. Apple Music and the commercial catalogue are not included in this random-mix action.

Cendora uses a Chrome offscreen document for audio playback. The service worker creates that audio document as needed, allowing supported in-panel playback to continue after the side panel is closed. Reopen Cendora to see the current player state and queue.

## Osho library

Switch to **Osho** from the header to browse the discourse catalogue. Choose **English** or **हिन्दी**, load the available series, and open a series to view its discourse parts. You can filter the series and discourse lists and refresh the catalogue from the panel.

When in-app playback is authorized, selecting a discourse starts that part and queues the remaining parts in the selected series. The discourse list can be collapsed while listening and reopened with **Select another discourse**. The queue remains available for jumping directly to another part, and Previous, Next, and automatic advancement follow the selected series queue.

### Catalogue and listening progress

- Catalogue metadata is retrieved from the Internet Archive item [`osho-audio-discourses-collection`](https://archive.org/details/osho-audio-discourses-collection), under its `OSHO_WORLD/English/` and `OSHO_WORLD/Hindi/` folders.
- The catalogue is cached in `chrome.storage.local` for up to 12 hours. You can manually refresh it from the Osho series view.
- Listening progress is stored locally in the current Chrome profile. The history tracks the last position, accumulated listened time, and completion state for each discourse.
- A discourse is marked complete after at least 90% of its known duration has been accumulated through normal forward playback. Seeking and large playback jumps are not counted as listened time.
- This listening history is not an account-based or cross-device sync feature.

### Important Osho rights notice

The Internet Archive collection is a third-party upload. Its availability does not establish permission to stream or otherwise use the recordings. Cendora therefore keeps in-app Osho playback locked until the user confirms that they already hold written authorization from the relevant rights holder for the intended streaming use.

The confirmation in Cendora is only an acknowledgement. It does **not** verify a permission document, grant a licence, or create rights. Do not enable or use in-app streaming unless the written authorization covers the specific recordings and intended use. Catalogue browsing and opening the source collection remain separate from that authorization check.

Cendora is an independent project and is not affiliated with or endorsed by OSHO International Foundation, OSHO World, or Internet Archive. Review the [OSHO International Foundation copyright notice](https://osho-international-foundation.com/copyrights/) and the rights applicable to the recordings before use.

## Appearance and preferences

Cendora includes three appearance modes:

- **System** — follows the operating system/browser colour preference.
- **Light** — uses the light interface.
- **Dark** — uses the dark interface.

The extension stores the selected theme, player state, queue metadata, and supported provider settings in Chrome's local extension storage. The Osho catalogue cache, selected language/series, authorization acknowledgement, and listening progress are also kept locally in the current Chrome profile.

## Install in Chrome

This repository's extension files are inside the `Cendora/` project directory. In the **Load unpacked** dialog, select the directory that directly contains `manifest.json`, `popup.html`, and `service-worker.js`.

1. Download or clone this repository and extract it if you downloaded an archive.
2. Open `chrome://extensions` in Google Chrome.
3. Turn on **Developer mode**.
4. Select **Load unpacked**.
5. Choose the `Cendora` directory from this repository.
6. Click the Cendora toolbar icon to open the docked side panel.

Chrome 116 or later is required. After changing the extension's files, return to `chrome://extensions` and click **Reload** on the Cendora card.

### Put Cendora on the right

Chrome controls the browser-wide side-panel position. Open **Chrome Settings → Appearance → Side panel → Right**. Cendora requests Chrome's native side panel and opens in the position selected in Chrome; an extension cannot force the browser's global left/right preference.

If Cendora still opens as a floating popup, reload the unpacked extension and make sure Chrome is loading this repository's `Cendora` directory. Remove any older duplicate Cendora installation if one is still enabled.

## Optional provider setup

### Jamendo

Open **Music sources**, paste your Jamendo Client ID, and select **Save**. Jamendo validates the Client ID when a search is made. Follow Jamendo's API terms and the licence shown for each result. This integration does not provide offline downloads or persistent music-file caching.

### Apple Music

Deploy and configure the included gateway separately. The gateway must have valid Apple Music developer credentials and be served from the configured HTTPS origin. Enter that gateway URL and your two-letter Apple Music storefront in **Music sources**, then choose **Connect / check Apple Music**. The Apple `.p8` private key belongs on the gateway server, not in the extension. Full-song playback requires the listener to authorize an eligible Apple Music subscription.

### Commercial catalogue

The commercial catalogue connection is intended for a controlled partner integration. Deploy the gateway, configure its secrets server-side, and obtain written approval for the exact product experience, territories, usage category, playback model, and reporting obligations before enabling it. The extension's gateway token is stored in the local Chrome profile; do not distribute a shared operator token in a public extension build. A public service needs an appropriate per-user authentication and token design.

See [`partner-gateway/README.md`](partner-gateway/README.md) and [`partner-gateway/.env.example`](partner-gateway/.env.example) for the separate gateway configuration. The gateway is not required for the core Audius player or Jamendo after its Client ID is configured.

## Privacy and third-party services

Cendora does not require a Cendora user account. Extension preferences and listening state are saved in the current Chrome profile using `chrome.storage.local`; they are not automatically synced through a Cendora account. When you use a provider feature, the relevant provider or configured gateway receives the requests needed for that feature. An enabled commercial gateway may also receive playback usage reports as part of its partner integration.

Review the provider terms and the repository's [`privacy-policy.html`](privacy-policy.html) before using or distributing the extension. A separately deployed gateway has its own server-side processing, logging, and privacy responsibilities.

## Development and tests

The extension's automated tests use Node.js and the built-in test runner. From the `Cendora/` project root, run:

```bash
npm test
```

The optional partner gateway has its own package and tests. It requires Node.js 20.6 or newer:

```bash
cd partner-gateway
npm test
```

These tests use controlled test data and mocks. They do not verify live provider credentials, account eligibility, partner rights agreements, territory approvals, or real-world playback.

## Project structure

```text
Cendora/
├── manifest.json          # Manifest V3 configuration and native side-panel entry
├── popup.html             # Music and Osho panel interface
├── popup.css              # Responsive panel styling and themes
├── popup.js               # Interface, provider search, and user interactions
├── service-worker.js      # Side-panel behavior and offscreen-document lifecycle
├── offscreen.html/js      # Background audio engine and playback state
├── providers/             # Audius, Jamendo, Osho, Apple, and partner adapters
├── partner-gateway/       # Optional separately deployed Node.js gateway
├── tests/                 # Extension test suites
├── assets/                # Project visual assets
├── icons/                 # Extension toolbar/store icons
├── privacy-policy.html    # Privacy policy document
├── CHANGELOG.md           # Version history
├── CONTRIBUTING.md        # Contribution guide
├── CODE_OF_CONDUCT.md     # Community standards
├── SECURITY.md            # Security reporting guidance
└── SIDE_PANEL_SETUP.md    # Side-panel installation and troubleshooting
```

## Related documentation

- [`SIDE_PANEL_SETUP.md`](SIDE_PANEL_SETUP.md) — side-panel installation and troubleshooting.
- [`partner-gateway/README.md`](partner-gateway/README.md) — Apple Music and commercial gateway setup and compliance notes.
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — contribution workflow.
- [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) — community standards.
- [`SECURITY.md`](SECURITY.md) — security reporting guidance.
- [`CHANGELOG.md`](CHANGELOG.md) — version history.
- [`LICENSE`](LICENSE) and [`license.txt`](license.txt) — repository licence files.
