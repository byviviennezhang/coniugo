// Versions 1.6.2 and 1.6.3 bundled the dictionary as an escaped JSON string.
// Recover data only, never execute cached JavaScript.
export function legacyDictionary(source) {
  const marker = 'JSON.parse(`';
  const start = source.indexOf(marker);
  if (start < 0) return '';
  const end = source.indexOf('`)', start + marker.length);
  if (end < 0) return '';
  return source.slice(start + marker.length, end)
    .replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|.)/g, (_, code) =>
      code.length === 1 ? code : String.fromCharCode(parseInt(code.slice(1), 16)));
}

async function matches(text, hash) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('') === hash;
}

export async function loadDictionary(hash) {
  const url = new URL('./catalog-' + hash + '.json', import.meta.url).href;
  let cache;
  try {
    cache = await caches.open('coniugo-catalog-v1');
    const saved = await cache.match(url);
    if (saved) {
      const text = await saved.text();
      if (await matches(text, hash)) return JSON.parse(text);
      await cache.delete(url);
    }
  } catch { /* Storage may be disabled. */ }

  async function remember(text) {
    const records = JSON.parse(text);
    try { await cache?.put(url, new Response(text)); } catch { /* Quota exhausted. */ }
    return records;
  }
  for (const version of ['1.6.3', '1.6.2']) {
    try {
      const old = await caches.match(new URL('./app.js?v=' + version, import.meta.url).href);
      if (!old) continue;
      const text = legacyDictionary(await old.text());
      if (text && await matches(text, hash)) return remember(text);
    } catch { /* Fall through to the next source. */ }
  }
  const status = globalThis.document?.querySelector('#startup p');
  if (status) status.textContent = 'Downloading verbs…';
  const response = await fetch(url, { signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw Error('Dictionary unavailable');
  const text = await response.text();
  if (!await matches(text, hash)) throw Error('Incomplete dictionary');
  return remember(text);
}
