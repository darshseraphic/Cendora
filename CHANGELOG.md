# Changelog

All notable changes to the public Cendora project are recorded here. This changelog describes the public music-player release line only.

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
