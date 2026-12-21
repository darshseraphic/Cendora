export const OSHO_ARCHIVE_IDENTIFIER = "osho-audio-discourses-collection";
export const OSHO_ARCHIVE_FOLDER = "OSHO_WORLD";
export const OSHO_ARCHIVE_DETAILS_URL = `https://archive.org/details/${OSHO_ARCHIVE_IDENTIFIER}`;
export const OSHO_ARCHIVE_DIRECTORY_URL = `https://archive.org/download/${OSHO_ARCHIVE_IDENTIFIER}/OSHO_WORLD/`;

const PAGE_SIZE = 1000;
const MAX_FILES = 30000;

async function readJson(url, signal, fetchImpl) {
  const response = await fetchImpl(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal
  });
  if (!response.ok) throw new Error(`Internet Archive returned HTTP ${response.status}.`);
  const payload = await response.json();
  if (payload?.error) throw new Error(String(payload.error));
  return payload;
}

function resultOf(payload) {
  if (Array.isArray(payload?.result)) return payload.result;
  if (Array.isArray(payload?.files)) return payload.files;
  if (Array.isArray(payload)) return payload;
  return [];
}

function safeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

export function archiveDownloadUrl(filePath) {
  const path = String(filePath || "").replace(/^\/+/, "");
  return `https://archive.org/download/${OSHO_ARCHIVE_IDENTIFIER}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

export function cleanOshoSeriesTitle(folderName) {
  return String(folderName || "")
    // Some Hindi series folders end with a range such as "#1-10 – Osho World";
    // English folders commonly use "01-11 – Osho World". Also handle a
    // single-part marker such as "01 – Osho World".
    .replace(/\s*[#(]?\s*\d{1,3}(?:\s*[-–—]\s*\d{1,3})?\s*[)]?\s*[–—-]\s*Osho World\s*$/i, "")
    .replace(/\s*[–—-]\s*Osho World\s*$/i, "")
    // Hindi catalogue folders use a three-digit ordering prefix (001-, 002-…).
    .replace(/^\s*\d{1,3}\s*[-.]\s*/, "")
    .trim();
}

function deriveDiscourseNumber(fileName) {
  const match = String(fileName || "").match(/(?:[_\s-])(\d{1,3})(?=\.mp3$)/i)
    || String(fileName || "").match(/(\d{1,3})(?=\.mp3$)/i);
  return match ? Number(match[1]) : 0;
}

function deriveDiscourseTitle(fileName, number) {
  if (number > 0) return `Discourse ${String(number).padStart(2, "0")}`;
  return String(fileName || "Discourse")
    .replace(/\.mp3$/i, "")
    .replace(/^OSHO[-_]?/i, "")
    .replace(/_/g, " ")
    .trim() || "Discourse";
}

export function buildOshoCatalogueFromFiles(files, language) {
  const languageName = language === "Hindi" ? "Hindi" : language === "English" ? "English" : "";
  if (!languageName) throw new Error("Choose English or Hindi before loading the Osho catalogue.");

  const prefix = `${OSHO_ARCHIVE_FOLDER}/${languageName}/`;
  const seriesMap = new Map();

  for (const file of files || []) {
    const name = String(file?.name || "").replace(/\\/g, "/");
    if (!name.startsWith(prefix) || !/\.mp3$/i.test(name)) continue;
    const relative = name.slice(prefix.length);
    const parts = relative.split("/").filter(Boolean);
    if (parts.length !== 2) continue;

    const folderName = parts[0];
    const fileName = parts[1];
    const seriesTitle = cleanOshoSeriesTitle(folderName) || folderName;
    const discourseNumber = deriveDiscourseNumber(fileName);
    const id = `osho:${languageName.toLowerCase()}:${name}`;
    const discourse = {
      id,
      provider: "osho",
      providerTrackId: name,
      archivePath: name,
      language: languageName,
      seriesTitle,
      title: deriveDiscourseTitle(fileName, discourseNumber),
      creator: "Osho",
      providerLabel: "Osho",
      discourseNumber,
      duration: 0,
      artworkUrl: "",
      streamUrl: archiveDownloadUrl(name),
      permalink: OSHO_ARCHIVE_DETAILS_URL,
      archiveDirectoryUrl: `${OSHO_ARCHIVE_DIRECTORY_URL}${encodeURIComponent(languageName)}/${folderName.split("/").map(encodeURIComponent).join("/")}/`,
      fileSize: safeNumber(file.size),
      playable: true
    };

    if (!seriesMap.has(folderName)) {
      seriesMap.set(folderName, {
        id: `osho-series:${languageName.toLowerCase()}:${folderName}`,
        folderName,
        title: seriesTitle,
        language: languageName,
        discourses: []
      });
    }
    seriesMap.get(folderName).discourses.push(discourse);
  }

  const series = [...seriesMap.values()]
    .map((entry) => {
      entry.discourses.sort((a, b) => {
        if (a.discourseNumber && b.discourseNumber) return a.discourseNumber - b.discourseNumber;
        if (a.discourseNumber) return -1;
        if (b.discourseNumber) return 1;
        return a.title.localeCompare(b.title);
      });
      return entry;
    })
    .sort((a, b) => a.title.localeCompare(b.title));

  if (!series.length) {
    throw new Error(`No MP3 discourses were found in the ${languageName} folder. The Internet Archive catalogue may have changed.`);
  }
  return series;
}

async function mapLimit(items, limit, mapper) {
  const output = new Array(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      output[index] = await mapper(items[index], index);
    }
  });
  await Promise.all(workers);
  return output;
}

export async function fetchOshoCatalogue(language, options = {}) {
  const languageName = language === "Hindi" ? "Hindi" : language === "English" ? "English" : "";
  if (!languageName) throw new Error("Unsupported Osho language.");
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const signal = options.signal;
  if (typeof fetchImpl !== "function") throw new Error("This browser does not support catalogue requests.");

  const countUrl = `https://archive.org/metadata/${OSHO_ARCHIVE_IDENTIFIER}/files_count`;
  const countPayload = await readJson(countUrl, signal, fetchImpl);
  const totalFiles = safeNumber(countPayload?.result ?? countPayload?.files_count);
  if (!totalFiles) throw new Error("Internet Archive did not return a file count for this collection.");
  if (totalFiles > MAX_FILES) {
    throw new Error(`This Internet Archive item lists ${totalFiles.toLocaleString()} files. The catalogue is larger than the safe scan limit (${MAX_FILES.toLocaleString()}); use the Archive directory link for browsing until pagination is narrowed.`);
  }
  const boundedCount = totalFiles;
  const offsets = Array.from({ length: Math.ceil(boundedCount / PAGE_SIZE) }, (_, index) => index * PAGE_SIZE);

  const pages = await mapLimit(offsets, 3, async (offset) => {
    const url = `https://archive.org/metadata/${OSHO_ARCHIVE_IDENTIFIER}/files?start=${offset}&count=${PAGE_SIZE}`;
    const payload = await readJson(url, signal, fetchImpl);
    return resultOf(payload);
  });
  const files = pages.flat();
  return buildOshoCatalogueFromFiles(files, languageName);
}
