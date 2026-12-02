import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

// Compares upstream blob identities with the published snapshot before downloading build inputs.
const REPOSITORY = "taigikeyboard/taigikeyboard";
export const SOURCES = {
  "kautian.csv": "dictionary/sources/official/kautian/data/kautian.csv",
  "kautian.ods": "dictionary/sources/official/kautian/data/raw/kautian.ods",
  "word_unigrams.tsv": "dictionary/shared/data/word_unigrams.tsv",
};
const UPDATE_URL = "https://taigikeyboard.tw/kautian-mirror/data/v6/latest.json";
// MOE word audio, fetched by scripts/fetch-audio.mjs at build time; a new release redeploys
export const AUDIO_ZIP_URL = "https://sutian.moe.edu.tw/media/senn/sutiau-mp3.zip";

// The audio zip's identity by content: its size and a hash of its central directory, which lists
// every member's name, size and CRC-32. MOE re-stamps the file (new ETag and Last-Modified) without
// changing a byte, so headers would redeploy and re-download 300 MB for nothing. Two byte-range
// requests, about 2 MB.
export async function zipIdentity(request = fetch) {
  async function range(spec) {
    const response = await request(AUDIO_ZIP_URL, { headers: { Range: `bytes=${spec}` }, signal: AbortSignal.timeout(60000) });
    const match = /^bytes (\d+)-\d+\/(\d+)$/.exec(response.headers.get("content-range") || "");
    if (response.status !== 206 || !match) throw new Error(`Audio zip check failed: ${AUDIO_ZIP_URL} → HTTP ${response.status} without a byte range`);
    return { bytes: Buffer.from(await response.arrayBuffer()), start: Number(match[1]), total: Number(match[2]) };
  }
  // the end-of-central-directory record sits in the last 22 + 65,535 (comment) bytes
  const tail = await range("-65557");
  const end = tail.bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw new Error(`Audio zip check failed: ${AUDIO_ZIP_URL} has no end-of-central-directory record`);
  const size = tail.bytes.readUInt32LE(end + 12);
  const offset = tail.bytes.readUInt32LE(end + 16);
  const inTail = offset >= tail.start;
  const directory = inTail ? tail.bytes.subarray(offset - tail.start, offset - tail.start + size) : (await range(`${offset}-${offset + size - 1}`)).bytes;
  if (directory.length !== size) throw new Error(`Audio zip check failed: central directory ${directory.length} of ${size} bytes`);
  return `${tail.total}|${createHash("sha256").update(directory).digest("hex")}`;
}

export function gitBlobSha(bytes) {
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}

export async function fetchUpstream({
  root = new URL("../", import.meta.url), request = fetch,
  token = process.env.GH_TOKEN, siteCommit = process.env.GITHUB_SHA,
  skipUnchanged = process.env.SKIP_UNCHANGED === "true",
  audioIdentity = () => zipIdentity(request),
} = {}) {
  async function api(path) {
    const response = await request(`https://api.github.com/repos/${REPOSITORY}/${path}`, {
      headers: { Accept: "application/vnd.github.object+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`Upstream metadata request failed: HTTP ${response.status}`);
    return response.json();
  }
  const { sha } = await api("commits/main");
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error("Invalid upstream commit");
  const entries = await Promise.all(Object.entries(SOURCES).map(async ([name, path]) => {
    const metadata = await api(`contents/${path}?ref=${sha}`);
    if (metadata.type !== "file" || !/^[a-f0-9]{40}$/.test(metadata.sha)) {
      throw new Error(`Invalid upstream file identity: ${name}`);
    }
    return [name, metadata.sha];
  }));
  const blobs = Object.fromEntries(entries);
  // only the scheduled check needs MOE: a push or manual run builds from the cached zip, so an MOE
  // outage or lapsed certificate never blocks a code or dictionary deploy
  const audio = await audioIdentity().catch((error) => {
    if (skipUnchanged) throw error;
    console.warn(`audio zip check skipped (${error.message}); building from the cached zip`);
    return null;
  });
  if (skipUnchanged) {
    const response = await request(UPDATE_URL, {
      cache: "no-cache", signal: AbortSignal.timeout(30000),
    });
    // A missing descriptor is the first deployment; other failures must not hide a failed check.
    if (!response.ok && response.status !== 404) {
      throw new Error(`Published dictionary check failed: HTTP ${response.status}`);
    }
    const published = response.ok ? await response.json() : null;
    if (siteCommit && published?.source?.siteCommit === siteCommit && published.format === 6 &&
        entries.every(([name, blob]) => published.source.blobs?.[name] === blob) &&
        published.source.audio === audio) {
      return { deploy: false, downloaded: 0, commit: sha, audio };
    }
  }
  // Reuse identical checked-out inputs; complete and verify every download before replacing files.
  const files = await Promise.all(entries.map(async ([name, blob]) => {
    const target = new URL(`extension/${name}`, root);
    try {
      if (gitBlobSha(await readFile(target)) === blob) return null;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    const response = await request(`https://raw.githubusercontent.com/${REPOSITORY}/${sha}/${SOURCES[name]}`, {
      signal: AbortSignal.timeout(120000),
    });
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (gitBlobSha(bytes) !== blob) throw new Error(`${name}: upstream blob integrity check failed`);
    return { target, bytes };
  }));
  for (const file of files.filter(Boolean)) await writeFile(file.target, file.bytes);
  await mkdir(new URL(".cache/", root), { recursive: true });
  await writeFile(new URL(".cache/upstream-source.json", root), JSON.stringify({
    repository: REPOSITORY, commit: sha, blobs, audio, siteCommit: siteCommit || null,
  }));
  return { deploy: true, downloaded: files.filter(Boolean).length, commit: sha, audio };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = await fetchUpstream();
  if (process.env.GITHUB_OUTPUT) {
    // the audio zip's download cache key: a new MOE release misses the cache and is fetched
    const audioKey = result.audio ? createHash("sha256").update(result.audio).digest("hex").slice(0, 16) : "unchecked";
    await appendFile(process.env.GITHUB_OUTPUT, `deploy=${result.deploy}\naudio-key=${audioKey}\n`);
  }
  console.log(result.deploy
    ? `Upstream ${result.commit}: downloaded ${result.downloaded} changed files; build required`
    : `Upstream ${result.commit}: published inputs and site code unchanged; skipping deployment`);
}
