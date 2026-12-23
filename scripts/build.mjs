import { build } from "esbuild";
import { mkdir, copyFile, cp, writeFile, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { gzipSync } from "node:zlib";
import { createHash } from 'node:crypto';
import catalog from '../src/catalog.mjs';
const pages = process.argv.includes("--pages");
const { version: baseVersion } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const version = pages ? baseVersion + "-" + (process.env.GITHUB_SHA || Date.now()) : baseVersion;
const out = pages ? resolve("dist/pages") : resolve(process.env.VERB_BUILD_DIR || "dist");
await mkdir(out, { recursive: true });
const dictionary = JSON.stringify(catalog);
const hash = createHash('sha256').update(dictionary).digest('hex');
const file = 'catalog-' + hash + '.json';
await writeFile(join(out, file), dictionary);
if (!pages) await writeFile(join(out, file + '.gz'), gzipSync(dictionary, {level:9}));
await build({
  entryPoints: ["src/app.mjs"],
  define: { __PAGES__: JSON.stringify(pages) },
  bundle: true,
  format: "esm",
  minify: true,
  outfile: join(out, "app.js"),
  target: "es2022",
  plugins: [{
    name: 'versioned-dictionary',
    setup(builder) {
      builder.onLoad({filter: /[\\/]catalog\.mjs$/}, ({path}) => ({
        contents: `import { loadDictionary } from './catalog-loader.mjs';
          export default await loadDictionary('${hash}');`,
        resolveDir: resolve(path, '..'),
      }));
    },
  }],
});
await build({
  entryPoints: ['src/bootstrap.mjs'], bundle: true, format: 'esm', minify: true,
  outfile: join(out, 'bootstrap.js'), target: 'es2022', define: { __APP_VERSION__: JSON.stringify(version) },
});
await build({
  entryPoints: ["src/appearance.mjs"],
  bundle: true,
  format: "iife",
  minify: true,
  outfile: join(out, "theme.js"),
  target: "es2022",
});
await cp("public", out, { recursive: true });
await writeFile(join(out, 'index.html'), (await readFile('public/index.html', 'utf8')).replaceAll('__APP_VERSION__', version));
await writeFile(join(out, 'sw.js'), (await readFile('public/sw.js', 'utf8')).replaceAll('__APP_VERSION__', version));
await copyFile("src/styles.css", join(out, "styles.css"));
await writeFile(
  join(out, "version.json"),
  JSON.stringify({ version, builtAt: new Date().toISOString() }),
);
if (pages) {
  const manifest = JSON.parse(await readFile('public/manifest.webmanifest', 'utf8'));
  await writeFile(join(out, 'manifest.webmanifest'), JSON.stringify({ ...manifest, id: './' }));
  const notices = await Promise.all(['LICENSE', 'data/CATALOG-LICENSE.md', 'node_modules/ts-fsrs/LICENSE']
    .map(path => readFile(path, 'utf8')));
  await writeFile(join(out, 'notices.txt'), ['Coniugo by Vivienne Zhang © 2026 · https://github.com/byviviennezhang/coniugo', ...notices].join('\n\n'));
  if ((await readFile(join(out, 'app.js'), 'utf8')).includes('./api/')) throw Error('Pages build contains server calls');
}
if (!pages) for (const file of ['app.js', 'bootstrap.js', 'theme.js', 'styles.css', 'index.html', 'sw.js', 'manifest.webmanifest', 'version.json']) {
  if (!pages) await writeFile(join(out, file + '.gz'), gzipSync(await readFile(join(out, file)), { level: 9 }));
}
console.log("Coniugo built.");
