# Changelog

All notable changes to the public Cendora project are recorded here.

## [0.8.2] - 2026-12-21

### Added

- Added Osho English and Hindi discourse catalogue browsing through Internet Archive metadata.
- Added series queues, direct discourse selection, collapse/reopen discourse list controls, and local listening-progress history.
- Added a playback authorization attestation gate; browsing remains available, but playback is locked until the user confirms that written authorization is already held.
- Added regression tests for Osho catalogue parsing, rights gating, playback queues, and progress tracking.

### Changed

- Preserved the Chrome side-panel entry point and the existing music, Apple Music, commercial gateway, theme, and player features.
- Added fixed Internet Archive host access for Osho catalogue and audio requests.
- Removed the unused duplicate root-level `image.png`; the referenced `assets/image.png` remains.

## [0.8.1] - 2026-12-21

### Changed

- Moved the extension interface from the toolbar popup into Chrome's persistent side panel.
- Kept the existing search, music-source settings, themes, playback controls, queue, random discovery, and provider integrations intact.
- Made the existing interface fluid so it adapts to the resizable side-panel width.

## [0.8.0] - 2026-11-09

### Added

- Initial clean public Cendora music-player release.
- Manifest V3 Chrome extension popup with a monochrome interface.
- System, Light, and Dark theme preferences.
- Audius music search, eligible-track playback, random discovery, creator information, and licence links.
- Optional Jamendo search and playback using a user-supplied Client ID.
- Creative Commons licence parsing and filtering for Jamendo results; licences containing the NonCommercial condition are excluded by the adapter.
- Unified search results from configured and available music sources.
- Random music queue generation.
- Playback queue with direct selection, Previous, Play/Pause, Next, seeking, volume control, and automatic queue advancement.
- Background playback using a Chrome offscreen document.
- Local storage of theme preference, configured provider details, playback state, and queue metadata.
- Optional Apple Music gateway adapter for catalogue search and a separately hosted MusicKit player.
- Optional commercial catalogue gateway adapter for a separately hosted, rights-approved partner integration.
- Privacy policy and automated provider/player test suites.

### Security and compliance notes

- Apple Music playback requires a separately operated compatible gateway, Apple developer configuration kept server-side, and an eligible listener subscription where required by Apple.
- The commercial catalogue adapter is not a licence or approval. It must only be used with a compatible gateway and written rights/compliance approval for the exact application, territories, and streaming model.
- Audius and Jamendo content remains subject to each provider's current API rules and track-specific licences.
- No Cendora advertising or analytics are included in this release.

### Known limitations

- Live provider availability, API rate limits, track streamability, gateway uptime, and provider-side restrictions are outside Cendora's control.
- The Apple Music gateway and hosted player are not included in this repository.
- A commercial partner gateway and credentials are not included in this repository.
- Automated tests use controlled test doubles and do not replace live playback testing or a legal/provider compliance review.
