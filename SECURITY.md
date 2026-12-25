# Cendora Security

This document describes the security model and practical precautions for Cendora 0.8.3. It is not a guarantee that the extension or external providers are free from vulnerabilities. Cendora has not been represented as independently security-audited.

## Security model

Cendora is a Chrome Manifest V3 extension. Its main components are:

- The side-panel interface, which collects user actions and displays music results and the Osho catalogue.
- Audius and Jamendo adapters, which request music catalogue information and eligible audio streams.
- An Internet Archive adapter, which requests Osho catalogue metadata only.
- A service worker, which opens the side panel, forwards player commands, and provides the storage bridge for the offscreen document.
- An offscreen audio document, which handles Audius and Jamendo playback and queue state.

Cendora does not use content scripts, does not need to inspect pages you visit, and does not collect your browsing history. Osho recordings are not played, proxied, downloaded, or queued by Cendora. Selecting an Osho source link opens an Internet Archive page in a new tab.

## Chrome permissions

The manifest requests:

- **`storage`** — save preferences, Jamendo configuration, playback state, queue metadata, and Osho catalogue cache in the local Chrome profile.
- **`offscreen`** — create the offscreen audio document for music playback that can continue when the side panel is closed.
- **`sidePanel`** — display Cendora in Chrome's side panel.
- **Fixed Audius and Jamendo host access** — contact the music APIs and audio delivery hosts used by those providers.
- **Fixed Internet Archive host access** — retrieve Osho catalogue metadata. Cendora does not request individual Osho audio files.

This release does not declare optional arbitrary gateway permissions. It does not include Apple Music or MassiveMusic client adapters, and no corresponding server-side gateway is included in this repository.

## Data stored locally

Cendora uses `chrome.storage.local`. Depending on how you use the extension, local data may include:

- Theme preference.
- Current music playback state, volume, and queue metadata.
- A Jamendo Client ID that you choose to enter.
- Osho catalogue cache, selected language, selected series, and catalogue refresh timestamps.
- Playback error/status data needed to display the player state.

Chrome extension local storage is not a password vault. Do not enter passwords, private keys, or credentials that are intended to remain server-side. A Jamendo Client ID is stored locally and should be treated as a client identifier, not as a secret.

## Data sent to third-party services

When you use a feature, Cendora sends the requests needed for that feature. The service may receive ordinary connection information such as your IP address, request time, and browser user agent, as well as the search terms or identifiers needed to fulfil the request.

- **Audius** receives music search, discovery, and stream requests.
- **Jamendo** receives search requests and the Client ID you configured; playback requests are sent to the audio host returned by its API.
- **Internet Archive** receives catalogue metadata requests when you browse or refresh the Osho catalogue. When you select a source link, the browser opens the Internet Archive item page. Cendora itself does not fetch or stream Osho audio files.

Third-party services process information under their own privacy policies and terms. Review those policies before using the relevant provider. See the [Privacy Policy](privacy-policy.html) for the summary of Cendora's data practices.

## Practical precautions

- Install Cendora only from a repository or release that you trust.
- Review Chrome permission prompts and verify that they match the permissions documented here and in `manifest.json`.
- Keep Chrome updated.
- Do not share your Chrome profile or local extension data with others.
- Review provider terms, track-specific licences, and content rights independently; the presence of a catalogue entry does not prove that a recording is authorized for every use.
- Internet Archive availability does not establish ownership, uploader authority, or permission to access, reproduce, or stream an Osho recording. Cendora's Osho catalogue is metadata-only and its source links open outside the extension.

## Reporting a vulnerability

Please report suspected security vulnerabilities privately. Do not publish exploit details, credentials, personal data, or proof-of-concept material in a public issue before the maintainer has had an opportunity to assess the report.

Contact:

**Darshseraphic**  
[Darsh.seraphic@gmail.com](mailto:Darsh.seraphic@gmail.com)

Include the affected Cendora version, Chrome version, operating system, steps to reproduce, impact, and any sanitized logs. Do not send active API keys, passwords, or other credentials. There is no published bug-bounty programme or guaranteed response time at this stage.
