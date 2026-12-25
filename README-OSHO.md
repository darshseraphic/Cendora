# Cendora Osho mode (v0.7.2)

## Catalogue source and structure

Cendora reads the Internet Archive metadata API for the item `osho-audio-discourses-collection`. It requests the item file count, fetches the `files` list in pages, then keeps MP3 files directly inside the English or Hindi series folders under `OSHO_WORLD/`. A folder becomes a discourse series; its MP3 files become individual parts, ordered by the number near the end of each filename.

The catalogue is cached in `chrome.storage.local` for up to 12 hours. The user can refresh it from the series list.

## User flow

1. Click **Osho** in the Cendora header. Cendora switches from Music mode to Osho mode; Music search, Music sources, and Random music are hidden.
2. Choose English or Hindi.
3. Select a discourse series.
4. Select any discourse part to start it immediately. Cendora queues every part in that series and sets the selected part as the current queue item.
5. In the Osho queue, click any row to jump directly to that discourse. Previous, Next, and automatic advancement navigate within the series queue.
6. Click **Music** in the header to return to Music mode. This stops and clears the active queue, but does not erase Osho listening history.

## Listening history

Listening state is stored locally in `chrome.storage.local`, keyed by the archive path and language. The extension records current position, duration, accumulated listened seconds, completion state, and the last-listened time. A check mark appears after at least 90% of a discourse's known duration has been accumulated through normal forward playback. Large jumps and seeks are excluded from the listened-time counter. The history is local to the current Chrome profile; it is not synced to a Cendora server.

## Playback authorization

Internet Archive upload availability does not establish third-party streaming permission. OSHO International Foundation states that it owns rights to Osho audio works and requires explicit permission to transmit or otherwise exploit protected material. Cendora allows catalogue browsing but requires the user to attest that written authorization for this application and streaming use has already been obtained before it will play the archive MP3s.

**The checkbox is only an acknowledgement. It is not a licence, does not verify the user's document, and does not grant rights.** Do not enable or distribute playback unless the relevant rights holder's written authorization covers these exact recordings, interactive/on-demand streaming, territories, audience, and intended use. Cendora is independent and is not affiliated with or endorsed by OSHO International Foundation, OSHO World, or Internet Archive.

## Technical notes

- Source item: `osho-audio-discourses-collection`.
- Catalogue endpoint: `https://archive.org/metadata/{identifier}/files_count`, followed by paginated `.../files?start=...&count=...` requests.
- Audio streams directly from the corresponding `https://archive.org/download/{identifier}/{path}` URL; the extension does not download the MP3 into extension storage.
- The offscreen audio document sends local storage operations through the service worker because Offscreen Documents do not expose `chrome.storage`.
- Osho progress is counted only while an Osho track is playing in the Osho queue.
- Switching to Music stops the current Osho queue. It does not delete the saved Osho history.


## v0.7.2 discourse-list behaviour

After a discourse starts (either from the discourse list or by jumping to a queue item), the full discourse list collapses behind **Select another discourse**. Tap that control to reopen the list. The expanded/collapsed preference is stored locally, and a series selection starts with the list expanded. The player transport and full queue remain available below the collapsed selector.
