// MOE sutiau-mp3.zip → dist/audio/<id/1000>/<id>.mp3 (word audio, bytes unchanged: CC BY-ND)
// Not part of `npm run build` (300 MB download); run before build:entries so entries get `audio`.
// Follows MOE's current release: the zip's identity (its size and central directory, see
// fetch-upstream.mjs) decides whether the cached copy in .cache/ is still current. Integrity comes
// from TLS (no -k) and a CRC check of every member. When MOE cannot be reached, a cached copy is
// used, except where AUDIO_REQUIRE_CURRENT=true (the scheduled deploy, whose job is to follow MOE).
// Needs curl + unzip on PATH.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AUDIO_DIR, audioBucketOf } from "../src/data-paths.js";
import { AUDIO_ZIP_URL, zipIdentity } from "./fetch-upstream.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ZIP_NAME_RE = /^(\d+)\(1\)\.mp3$/;

const CACHE_PATH = join(ROOT, ".cache/sutiau-mp3.zip");
// the identity of the release in CACHE_PATH, written once the download is checked
const CACHE_ID_PATH = `${CACHE_PATH}.id`;
const OUT_DIR = join(ROOT, "dist", AUDIO_DIR);
// written last, so a present stamp means dist/audio holds that whole release
const STAMP_PATH = join(OUT_DIR, ".source-id");

const readIfExists = (path) => (existsSync(path) ? readFileSync(path, "utf8") : null);

function fetchZip(identity) {
  if (existsSync(CACHE_PATH) && readIfExists(CACHE_ID_PATH) === identity) return;
  const partPath = `${CACHE_PATH}.part`;
  mkdirSync(dirname(CACHE_PATH), { recursive: true });
  console.log(`downloading ${AUDIO_ZIP_URL}`);
  // a dropped transfer (seen 2026-11-14) is retried and resumed within this run; a part left by an
  // earlier run may be another release, so it is not resumed
  rmSync(partPath, { force: true });
  execFileSync("curl", ["-sSfL", "--retry", "5", "--retry-all-errors", "-C", "-", "-o", partPath, AUDIO_ZIP_URL], { stdio: "inherit" });
  const length = identity.split("|")[0];
  if (String(statSync(partPath).size) !== length) {
    throw new Error(`sutiau-mp3.zip: downloaded ${statSync(partPath).size} bytes, MOE announced ${length}; run again`);
  }
  // every member's CRC: a truncated or corrupted download fails here
  execFileSync("unzip", ["-tqq", partPath]);
  renameSync(partPath, CACHE_PATH);
  writeFileSync(CACHE_ID_PATH, identity);
}

// Unzip beside the cache (same filesystem as dist/, so renames work). The zip already uses
// the {id/1000}/ buckets, so only `<id>(1).mp3` → `<id>.mp3` changes before the swap.
function extract(identity) {
  const work = mkdtempSync(join(dirname(CACHE_PATH), "audio-"));
  try {
    const staged = join(work, AUDIO_DIR);
    execFileSync("unzip", ["-q", CACHE_PATH, "-d", staged]);
    let count = 0;
    for (const bucket of readdirSync(staged)) {
      for (const file of readdirSync(join(staged, bucket))) {
        const id = Number(ZIP_NAME_RE.exec(file)?.[1]);
        if (!id || String(audioBucketOf(id)) !== bucket) throw new Error(`unexpected file in zip: ${bucket}/${file}`);
        renameSync(join(staged, bucket, file), join(staged, bucket, `${id}.mp3`));
        count++;
      }
    }
    writeFileSync(join(staged, ".source-id"), identity);

    // keep the old dist/audio until the new one is in place, so a failed swap loses nothing
    const previous = join(work, "previous");
    mkdirSync(dirname(OUT_DIR), { recursive: true });
    if (existsSync(OUT_DIR)) renameSync(OUT_DIR, previous);
    try {
      renameSync(staged, OUT_DIR);
    } catch (err) {
      if (existsSync(previous)) renameSync(previous, OUT_DIR);
      throw err;
    }
    console.log(`audio: ${count} files → ${OUT_DIR}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const identity = await zipIdentity().catch((error) => {
  const cached = readIfExists(CACHE_ID_PATH);
  if (process.env.AUDIO_REQUIRE_CURRENT === "true" || !cached || !existsSync(CACHE_PATH)) throw error;
  console.warn(`audio: ${error.message}; using the cached zip`);
  return cached;
});
if (readIfExists(STAMP_PATH) === identity) {
  console.log(`audio: ${OUT_DIR} already holds MOE's current zip`);
} else {
  fetchZip(identity);
  extract(identity);
}
