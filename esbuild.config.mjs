import { build, context } from "esbuild";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { SEARCH_INDEX_PATH } from "./scripts/build-entries.mjs";
import { INDEX_PATH } from "./src/data-paths.js";

const options = {
  entryPoints: ["src/main.js"],
  bundle: true,
  format: "esm",
  minify: true,
  outfile: "dist/app.js",
  banner: { js: "/*! kautian-mirror (Apache-2.0) — see licenses/ */" },
  target: ["es2022"],
  logLevel: "info",
};

if (!existsSync(SEARCH_INDEX_PATH)) {
  console.error(`FAIL: ${SEARCH_INDEX_PATH} missing — run \`npm run build:index\` first`);
  process.exit(1);
}
mkdirSync(dirname(join("dist", INDEX_PATH)), { recursive: true });
cpSync(SEARCH_INDEX_PATH, join("dist", INDEX_PATH));
cpSync("src/index.html", "dist/index.html");
cpSync("src/styles.css", "dist/styles.css");
cpSync("src/favicon.svg", "dist/favicon.svg");
cpSync("src/og-image.png", "dist/og-image.png");
// same typeface as taigikeyboard.tw/taigi-converter (jf open 粉圓, SIL OFL 1.1)
mkdirSync("dist/fonts", { recursive: true });
cpSync("vendor/taigi-converter/jf-openhuninn-2.1.ttf", "dist/fonts/jf-openhuninn-2.1.ttf");
// settings-panel typefaces, the taigikeyboard roster (芫荽, 源樣明體, 源樣烏體; SIL OFL 1.1),
// CJK-subset by scripts/subset-fonts.sh
cpSync("fonts", "dist/fonts", { recursive: true, filter: (path) => !path.endsWith(".txt") });
// ship the Apache-2.0 and OFL license texts with the bundle
mkdirSync("dist/licenses", { recursive: true });
cpSync("LICENSE", "dist/licenses/kautian-mirror.txt");
cpSync("fonts/OFL-1.1.txt", "dist/licenses/fonts-OFL-1.1.txt");

if (process.argv.includes("--serve")) {
  const ctx = await context(options);
  await ctx.watch();
  await ctx.serve({ servedir: "dist", port: 8000 });
} else {
  await build(options);
}
