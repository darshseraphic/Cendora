import test from "node:test";
import assert from "node:assert/strict";
import {
  OSHO_ARCHIVE_IDENTIFIER,
  archiveDownloadUrl,
  buildOshoCatalogueFromFiles,
  cleanOshoSeriesTitle,
  fetchOshoCatalogue
} from "../providers/oshoArchive.js";

const sampleFiles = [
  { name: "OSHO_WORLD/English/A Bird on the Wing 01-11 – Osho World/OSHO-A_Bird_on_the_Wing_02.mp3", size: "30400000" },
  { name: "OSHO_WORLD/English/A Bird on the Wing 01-11 – Osho World/OSHO-A_Bird_on_the_Wing_01.mp3", size: "34800000" },
  { name: "OSHO_WORLD/English/A Bird on the Wing 01-11 – Osho World/OSHO-A_Bird_on_the_Wing_02.png", size: "42000" },
  { name: "OSHO_WORLD/English/Ancient Music in the Pines 01-09 - Osho World/OSHO_Ancient_Music_03.mp3", size: "1200" },
  { name: "OSHO_WORLD/Hindi/001-Adhyatam Upanishad/OSHO-Adhyatam_Upanishad_01.mp3", size: "1200" },
  { name: "OSHO_WORLD/Hindi/006-Anahad Mein Bisram #1-10 – Osho World/OSHO-Anahad_Mein_Bisram_01.mp3", size: "1200" },
  { name: "OTHER/English/Not Osho/test.mp3", size: "100" }
];

test("Osho catalogue groups English MP3s by series, filters other files and sorts discourse numbers", () => {
  const series = buildOshoCatalogueFromFiles(sampleFiles, "English");
  assert.equal(series.length, 2);
  assert.equal(series[0].title, "A Bird on the Wing");
  assert.deepEqual(series[0].discourses.map((track) => track.discourseNumber), [1, 2]);
  assert.equal(series[0].discourses[0].title, "Discourse 01");
  assert.equal(series[0].discourses[0].provider, "osho");
  assert.equal(series[0].discourses[0].language, "English");
  assert.equal(series[0].discourses[0].playable, true);
  assert.equal(series[1].title, "Ancient Music in the Pines");
});

test("Osho catalogue rejects unsupported languages and strips Osho World folder suffixes", () => {
  assert.throws(() => buildOshoCatalogueFromFiles(sampleFiles, "French"), /Choose English or Hindi/);
  assert.equal(cleanOshoSeriesTitle("A Bird on the Wing 01-11 – Osho World"), "A Bird on the Wing");
  assert.equal(cleanOshoSeriesTitle("Ancient Music in the Pines 01-09 - Osho World"), "Ancient Music in the Pines");
  assert.equal(cleanOshoSeriesTitle("001-Adhyatam Upanishad"), "Adhyatam Upanishad");
  assert.equal(cleanOshoSeriesTitle("006-Anahad Mein Bisram #1-10 – Osho World"), "Anahad Mein Bisram");
  assert.equal(cleanOshoSeriesTitle("041-Jesus Crucified Again 01 – Osho World"), "Jesus Crucified Again");
});

test("Hindi catalogue removes numeric folder prefixes and keeps Hindi series entries", () => {
  const hindiFiles = [
    { name: "OSHO_WORLD/Hindi/001-Adhyatam Upanishad/OSHO-Adhyatam_Upanishad_01.mp3", size: "1200" },
    { name: "OSHO_WORLD/Hindi/001-Adhyatam Upanishad/OSHO-Adhyatam_Upanishad_02.mp3", size: "1200" },
    { name: "OSHO_WORLD/Hindi/006-Anahad Mein Bisram #1-10 – Osho World/OSHO-Anahad_Mein_Bisram_01.mp3", size: "1200" }
  ];
  const series = buildOshoCatalogueFromFiles(hindiFiles, "Hindi");
  assert.equal(series.find((entry) => entry.folderName.startsWith("001-"))?.title, "Adhyatam Upanishad");
  assert.equal(series.find((entry) => entry.folderName.startsWith("006-"))?.title, "Anahad Mein Bisram");
  assert.deepEqual(series.find((entry) => entry.title === "Adhyatam Upanishad")?.discourses.map((track) => track.discourseNumber), [1, 2]);
});

test("Osho archive URLs safely encode spaces and Unicode path segments", () => {
  const url = archiveDownloadUrl("OSHO_WORLD/English/A Bird – Osho World/talk 01.mp3");
  assert.equal(url, `https://archive.org/download/${OSHO_ARCHIVE_IDENTIFIER}/OSHO_WORLD/English/A%20Bird%20%E2%80%93%20Osho%20World/talk%2001.mp3`);
});

test("Osho catalogue fetch reads paginated Internet Archive metadata", async () => {
  const requests = [];
  const fetchImpl = async (input) => {
    const url = new URL(String(input));
    requests.push(url);
    if (url.pathname.endsWith("/files_count")) {
      return new Response(JSON.stringify({ result: sampleFiles.length }), { status: 200, headers: { "content-type": "application/json" } });
    }
    assert.equal(url.pathname, `/metadata/${OSHO_ARCHIVE_IDENTIFIER}/files`);
    const start = Number(url.searchParams.get("start"));
    const count = Number(url.searchParams.get("count"));
    return new Response(JSON.stringify({ result: sampleFiles.slice(start, start + count) }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const catalogue = await fetchOshoCatalogue("English", { fetchImpl });
  assert.equal(catalogue.length, 2);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].searchParams.get("start"), "0");
  assert.equal(requests[1].searchParams.get("count"), "1000");
});
