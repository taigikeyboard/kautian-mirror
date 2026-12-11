// 聲韻調索引 items MOE's own index lacks (it lists headword readings only): the 韻母 and 聲調 that
// only 語音差異 readings use (偏泉腔 ir / er, 混合腔 or / ior / ionn / ioo, 鹿港 第6調). Shared
// by build-entries browseData, which fails the build when the data's set differs, and the sidebar
// (src/browse.js browseNav: these 韻母 after MOE's, tones in number order).
export const DIALECT_RHYMES = ["ir", "irn", "er", "erh", "erm", "ere", "ereh", "or", "orh", "ior", "iorh", "ionn", "ioo"];
export const DIALECT_TONES = [6];

// a syllable only 語音差異 has (build-entries syllableRows splits headword readings on MOE's
// 韻母 / 聲調 alone, so the build fails should a headword reading have one)
export const isDialectSyllable = (rhyme, tone) => DIALECT_RHYMES.includes(rhyme) || DIALECT_TONES.includes(tone);
