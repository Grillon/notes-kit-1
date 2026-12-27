// Génère out/sw.js après `next build` : le service worker du mode hors ligne.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Fichiers nécessaires à l'application sans réseau. */
export const isNeededOffline = (file) =>
  file === 'index.html' ||
  file.startsWith('_next/static/') ||
  /^(favicon|icon[^/]*)\.png$/.test(file) ||
  file === 'manifest.json';

/** Code du service worker. `base` vaut "" en production et "/dev" en test. */
export function serviceWorker(base, files, version) {
  const urls = files.map((f) => (f === 'index.html' ? `${base}/` : `${base}/${f}`));
  return `// Généré par scripts/build-sw.mjs
const PAGE = ${JSON.stringify(`${base}/`)};
const PREFIX = ${JSON.stringify(`portable-notes:${base}:`)};
const CACHE = PREFIX + ${JSON.stringify(version)};
const URLS = ${JSON.stringify(urls)};
const KNOWN = new Set(URLS);

// Tout est mis en cache d'un bloc : page et scripts viennent du même build.
// Pas de skipWaiting : un onglet ouvert garde les fichiers de sa version.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      cache.addAll(URLS.map((url) => new Request(url, { cache: 'reload' })))
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))
      )
    )
  );
});

const cached = async (path) => (await caches.open(CACHE)).match(path);

// Réseau d'abord, pour ne jamais rester bloqué sur une ancienne version.
// Le cache sert sans réseau, en cas d'erreur ou après 4 secondes d'attente.
async function page(request) {
  const network = fetch(request);
  const slow = new Promise((resolve) => setTimeout(resolve, 4000));
  try {
    const response = await Promise.race([network, slow]);
    if (response && response.status < 500) return response;
  } catch {}
  return (await cached(PAGE)) || network;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Le reste passe normalement, notamment /dev/ vu depuis la production.
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (!KNOWN.has(url.pathname)) return;
  if (url.pathname === PAGE) {
    event.respondWith(page(request));
  } else if (url.pathname.includes('/_next/static/')) {
    // Le nom de ces fichiers change avec leur contenu.
    event.respondWith(cached(url.pathname).then((hit) => hit || fetch(request)));
  } else {
    event.respondWith(fetch(request).catch(async () => (await cached(url.pathname)) || Response.error()));
  }
});
`;
}

export function buildServiceWorker(out, base) {
  const files = readdirSync(out, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(out.length + 1).replaceAll('\\', '/'))
    .filter(isNeededOffline)
    .sort();
  if (!files.includes('index.html')) throw new Error(`index.html introuvable dans ${out}`);
  const hash = createHash('sha256');
  for (const file of files) hash.update(file).update(readFileSync(join(out, file)));
  writeFileSync(join(out, 'sw.js'), serviceWorker(base, files, hash.digest('hex').slice(0, 12)));
  return files.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const count = buildServiceWorker('out', process.env.BASE_PATH || '');
  console.log(`Service worker : ${count} fichiers disponibles hors ligne`);
}
