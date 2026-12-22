import { build } from "esbuild";
import { mkdir, copyFile, cp, writeFile, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { gzipSync } from "node:zlib";
import { catalogAsJSON } from './catalog-json.mjs';
const { version } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const out = resolve(process.env.VERB_BUILD_DIR || "dist");
await mkdir(out, { recursive: true });
await build({
  entryPoints: ["src/app.mjs"],
  bundle: true,
  format: "esm",
  minify: true,
  outfile: join(out, "app.js"),
  target: "es2022",
  // A large object literal makes WebKit compile the entire dictionary as code.
  // Parse the exact same records as data instead, keeping startup memory lower.
  plugins: [catalogAsJSON()],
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
for (const file of ['app.js', 'bootstrap.js', 'theme.js', 'styles.css', 'index.html', 'sw.js', 'manifest.webmanifest', 'version.json']) {
  await writeFile(join(out, file + '.gz'), gzipSync(await readFile(join(out, file)), { level: 9 }));
}
console.log("Coniugo built.");
