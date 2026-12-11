// Published data layout shared by the build scripts and the browser app (paths relative to dist/).
export const INDEX_PATH = "data/kautian.min.json";
export const ENTRIES_DIR = "data/entries";
// [entryId, hanzi, tl, mandarin] per 例句, entry order; fetched on the first results page
export const EXAMPLES_PATH = "data/examples.json";
// [entryId, 解說 joined by "\n", 詞彙比較 華語詞目 joined by "\n"] per entry with either; fetched
// only for the 華語全文 search type
export const DEFINITIONS_PATH = "data/definitions.json";
// 分類索引 + 聲韻調索引 + 疊字索引 (entry ids only, see build-entries browseData); fetched on the first index page
export const BROWSE_PATH = "data/browse.json";
export const BUCKET_SIZE = 500;
export const bucketOf = (entryId) => Math.floor(entryId / BUCKET_SIZE);
export const shardPath = (bucket) => `${ENTRIES_DIR}/${bucket}.json`;
// word audio (詞目音檔): same {id/1000}/{id}.mp3 layout as the official site and MOE's zip
export const AUDIO_DIR = "audio";
export const AUDIO_BUCKET_SIZE = 1000;
export const audioBucketOf = (entryId) => Math.floor(entryId / AUDIO_BUCKET_SIZE);
export const audioPath = (entryId) => `${AUDIO_DIR}/${audioBucketOf(entryId)}/${entryId}.mp3`;
