# Cendora Security

This document describes the security model and practical precautions for users of Cendora. It is not a guarantee that the extension or external providers are free from vulnerabilities. Cendora has not been represented as independently security-audited.

## Security model

Cendora is a Chrome Manifest V3 extension. Its primary components are:

- The side-panel UI, which gathers user actions and displays music results.
- Provider adapters, which communicate with supported music services or user-configured gateways.
- A Manifest V3 service worker, which forwards player commands and mediates storage requests.
- An offscreen document, which hosts the audio element and handles background playback.

The extension does not need to read the pages you visit to perform music search and playback. It does not include a content script, browsing-history feature, or page-content collection feature in this release.

## Chrome permissions

The manifest requests:

- **`storage`** — save preferences, provider configuration, playback state, and queue metadata in the user's Chrome extension storage.
- **`offscreen`** — create the offscreen audio document so playback can continue when the side panel is closed.
- **`sidePanel`** — show the existing Cendora interface in Chrome's side panel when the toolbar icon is clicked.
- **Fixed Audius and Jamendo host access** — contact the music API and delivery hosts used by those providers.
- **Fixed Internet Archive host access** — browse Osho catalogue metadata and request Osho MP3 streams when the user has saved the required authorization attestation.
- **Optional host access** — the manifest declares optional HTTPS host access for user-configured gateways, plus localhost addresses for development. When a user connects a gateway, Cendora requests access to the specific origin entered. Review the origin and trust the gateway operator before approving the prompt.

Cendora does not request access to all visited tabs, browsing history, bookmarks, or page contents in order to provide its normal search and playback features.

## Data stored locally

Cendora uses `chrome.storage.local`. Depending on how the user configures and uses the extension, local data may include:

- Theme preference.
- Current playback state, volume, and queue metadata.
- Jamendo Client ID entered by the user.
- Apple Music gateway URL and storefront setting.
- Optional commercial gateway URL, country, and gateway access token entered by the user.
- Playback error/status data needed to show the player state.
- Osho catalogue cache, selected language/series, local listening progress, and the user's playback-authorization attestation.

Chrome extension local storage is not a password vault. Do not enter a credential that you cannot safely keep in your local Chrome profile. In particular, never enter an Apple `.p8` private key or a shared partner/operator secret into the extension. Those secrets must remain on the relevant server. Any gateway token stored in extension storage should be scoped, revocable, and intended for client use.

## Data sent to providers

When you use a feature, Cendora sends the requests needed to provide it. Depending on enabled sources, the provider may receive search terms, track identifiers, Client IDs, storefront information, or gateway authorization tokens. The provider or gateway may also receive ordinary network information such as IP address, request timestamp, and user-agent information.

- **Audius** receives search/discovery and stream requests.
- **Jamendo** receives search requests and the Client ID you configured; audio is requested from the host returned by its API.
- **Apple Music gateway** receives catalogue queries and storefront details if you configure a compatible gateway. Its hosted player uses Apple's MusicKit and Apple services.
- **Optional commercial gateway** receives requests and may receive usage reports only when you configure and use a compatible approved gateway.
- **Internet Archive** receives Osho catalogue metadata requests and, when playback is enabled by the local authorization gate, requests for the selected MP3 stream.

Third-party services process data under their own privacy policies and terms. Osho listening history and the rights attestation remain in local Chrome storage and are not sent to Cendora. Review the [Privacy Policy](privacy-policy.html) and the relevant provider policies before use.

## Network and gateway precautions

- Use HTTPS for deployed Apple Music and commercial gateways. HTTP is permitted by the code only for localhost development.
- Verify the domain, operator, and certificate of any gateway before connecting.
- Do not use a gateway URL supplied by an untrusted person.
- Never distribute a shared gateway access token in a public extension package or repository.
- Use individual, scoped, short-lived, revocable tokens for any future public gateway deployment.
- Keep Apple developer private keys and partner credentials on the server, outside the extension and repository.
- Do not bypass provider authentication, territory restrictions, track availability checks, playback restrictions, or licence conditions.

## External services and content

Cendora is a client application. Audius, Jamendo, Apple, and any configured gateway are independent services. Track availability, stream URLs, content licences, API access, service security, and retention are controlled by those services and can change without notice.

The presence of a provider adapter does not mean that Cendora owns the music or has a blanket licence to use every item returned by a provider. Follow the licence and restrictions for each recording, the API terms, and any applicable subscription or territory requirements.

## How to keep Cendora safer

- Install Cendora only from a repository or release you trust.
- Review Chrome's permission prompts, especially optional gateway access.
- Keep Chrome updated.
- Do not share your Chrome profile, local extension data, Jamendo configuration, or gateway token with others.
- Use only gateways you control or have independently verified.
- Report unexpected permission requests or suspicious network behavior.

## Reporting a vulnerability

Please report suspected security vulnerabilities privately. Do not publish exploit details, credentials, personal data, or proof-of-concept material in a public issue before the maintainer has had an opportunity to assess the report.

Contact:

**Darshseraphic**  
[Darsh.seraphic@gmail.com](mailto:Darsh.seraphic@gmail.com)

Include the affected Cendora version, Chrome version, operating system, steps to reproduce, impact, and any sanitized logs. Do not send active API keys, private keys, passwords, or gateway tokens. There is no published bug-bounty programme or guaranteed response time at this stage.
