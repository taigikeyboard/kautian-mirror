// MOE sutiau-mp3.zip → data/audio.json: the 詞目 ids whose recording R2 serves byte for byte at
// https://audio.taigikeyboard.tw/kautian/<id/1000>/<id>.mp3, with the zip's SHA-256 (the site
// flags a play button from this list, never from the ODS alone, so a newer ODS shows no button for
// a file not uploaded yet). Files R2 lacks or holds different bytes for are listed in
// .cache/audio-upload.json; upload them (CC BY-ND: bytes unchanged, renamed only) and run this again:
//
//   node scripts/sync-audio.mjs [--zip PATH]          # default .cache/sutiau-mp3.zip, downloaded if missing
//   npx wrangler r2 bulk put community-dictionary-audio --remote -y -f .cache/audio-upload.json \
//     --ct audio/mpeg --cc "public, max-age=2592000" --concurrency 8
//
// Needs curl, unzip and, for the upload, a wrangler login to the bucket's Cloudflare account.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { AUDIO_LIST_PATH } from "./build-entries.mjs";
import { AUDIO_URL } from "../src/data-paths.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ZIP_URL = "https://sutian.moe.edu.tw/media/senn/sutiau-mp3.zip";
const MEMBER_RE = /^(\d+)\(1\)\.mp3$/;
const PROBES = 32;

const md5 = (path) => createHash("md5").update(readFileSync(path)).digest("hex");

// the extracted zip as [{ id, bucket, file }], extracting again when the zip changed
function members(zip, sha256) {
  const dir = join(ROOT, ".cache/sutiau");
  const stamp = join(dir, ".sha256");
  if (!existsSync(stamp) || readFileSync(stamp, "utf8") !== sha256) {
    rmSync(`${dir}.part`, { recursive: true, force: true });
    execFileSync("unzip", ["-q", zip, "-d", `${dir}.part`]);
    writeFileSync(join(`${dir}.part`, ".sha256"), sha256);
    rmSync(dir, { recursive: true, force: true });
    renameSync(`${dir}.part`, dir);
  }
  return readdirSync(dir).filter((bucket) => /^\d+$/.test(bucket)).flatMap((bucket) =>
    readdirSync(join(dir, bucket)).map((name) => {
      const id = Number(MEMBER_RE.exec(name)?.[1]);
      if (!id || String(Math.floor(id / 1000)) !== bucket) throw new Error(`unexpected file in zip: ${bucket}/${name}`);
      return { id, bucket, file: join(dir, bucket, name) };
    }));
}

// the ids whose R2 object has the local file's MD5 (R2's ETag for a single-part upload)
async function served(files) {
  const ok = new Set();
  const probe = `?probe=${Date.now()}`;
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const { id, file } = files[next++];
      const url = `${AUDIO_URL}/${Math.floor(id / 1000)}/${id}.mp3`;
      const response = await fetch(url + probe, { method: "HEAD" });
      if (response.ok) {
        if (response.headers.get("etag")?.replaceAll('"', "") === md5(file)) ok.add(id);
      } else if (response.status !== 404) {
        throw new Error(`HEAD ${url} → HTTP ${response.status}; run again when the bucket answers`);
      }
    }
  };
  await Promise.all(Array.from({ length: PROBES }, worker));
  return ok;
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { zip: { type: "string" } } });
  const zip = values.zip ?? join(ROOT, ".cache/sutiau-mp3.zip");
  if (!existsSync(zip)) {
    mkdirSync(dirname(zip), { recursive: true });
    execFileSync("curl", ["-fsSL", "-o", `${zip}.part`, ZIP_URL]);
    renameSync(`${zip}.part`, zip);
  }
  const sha256 = createHash("sha256").update(readFileSync(zip)).digest("hex");
  const files = members(zip, sha256);
  const ok = await served(files);
  const ids = files.map((f) => f.id).filter((id) => ok.has(id)).sort((a, b) => a - b);
  writeFileSync(AUDIO_LIST_PATH, `${JSON.stringify({ source: { url: ZIP_URL, sha256 }, ids })}\n`);
  const upload = files.filter((f) => !ok.has(f.id)).map((f) => ({ key: `kautian/${f.bucket}/${f.id}.mp3`, file: f.file }));
  writeFileSync(join(ROOT, ".cache/audio-upload.json"), JSON.stringify(upload));
  console.log(`audio: ${files.length} files in the zip, ${ids.length} served → data/audio.json; ${upload.length} to upload (.cache/audio-upload.json)`);
}
