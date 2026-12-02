// Published data layout shared by the build scripts and the browser app (paths relative to dist/).
export const INDEX_PATH = "data/kautian.min.json";
export const ENTRIES_DIR = "data/entries";
// [entryId, hanzi, tl, mandarin] per 例句, entry order; fetched on the first results page
export const EXAMPLES_PATH = "data/examples.json";
export const BUCKET_SIZE = 500;
export const bucketOf = (entryId) => Math.floor(entryId / BUCKET_SIZE);
export const shardPath = (bucket) => `${ENTRIES_DIR}/${bucket}.json`;
// word audio (詞目音檔): MOE's sutiau-mp3.zip files, bytes unchanged, in Cloudflare R2 under the same
// {id/1000}/{id}.mp3 layout as the official site (bucket shared with taigikeyboard/community-dictionary)
export const AUDIO_URL = "https://audio.taigikeyboard.tw/kautian";
export const audioPath = (entryId) => `${AUDIO_URL}/${Math.floor(entryId / 1000)}/${entryId}.mp3`;
