# 教典鬥搜揣

A Chrome MV3 extension that adds enhanced search suggestions to the Ministry of
Education's [Dictionary of Frequently-Used Taiwan Taiwanese](https://sutian.moe.edu.tw/).

## Features

- Tâi-lô with tone marks or tone numbers
- Pe̍h-ōe-jī (POJ), Hanzi, and Taiwanese Phonetic Symbols (TPS), with tone marks or Tâi-lô tone
  numbers (`ㄒㄧ1` = tone 1 only, `ㄒㄧㆷ4`)
- Mixed Hanji and romanization: `bē赴`, `be7赴`, or `袂hù` → 袂赴 (`bē-hù`)
- A character pinned to its reading: `行=hîng` → 行為, 旅行 (not 行路 `kiânn-lōo`)
- Approximate lookup from a standard Zhuyin keyboard
- Case-, tone-, and hyphen-insensitive matching
- Prefix, substring, abbreviation, and typo-tolerant search
- Raw regular expressions compatible with the dictionary, such as `^tshiau`
- Local-only processing with no collection or transmission of search terms

## Development

The extension lives in the `extension/` folder of
[kautian-mirror](https://github.com/taigikeyboard/kautian-mirror) and shares its search engine,
`kautian.ods` and build with the site. Run everything from the repository root:

```bash
git clone https://github.com/taigikeyboard/kautian-mirror.git
cd kautian-mirror
make init
make install
make build     # also builds extension/dist/ and extension/data/
make test
make bench
make package   # extension/kautian-extension.zip for the store
```

To install locally, open `chrome://extensions`, enable Developer mode, choose **Load unpacked**,
and select the `extension/` folder after running `make build`.

## License and Privacy

The extension includes an initial dictionary and checks during use for compatible JSON
updates hosted at <https://taigikeyboard.tw/kautian-mirror/>. Validated data is cached locally;
updates become available on the next page load. Failed downloads keep the current dictionary.
Checks use the same daily 09:00 Asia/Taipei boundary as the site. If the browser is closed,
the check runs on first use afterwards, once per daily window.
Searches remain local, and data-only updates do not require an extension release.

The source code is licensed under the Apache License 2.0. The headword data originates from the Ministry of
Education dictionary and is redistributed under
[CC BY-ND 3.0 TW](https://creativecommons.org/licenses/by-nd/3.0/tw/).

This is an unofficial third-party extension and is not affiliated with or endorsed by the Ministry
of Education. See the [privacy policy](PRIVACY.md) for data-handling details.
