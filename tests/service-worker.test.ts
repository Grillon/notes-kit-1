import { describe, expect, it, vi } from 'vitest';
import { isNeededOffline, serviceWorker } from '../scripts/build-sw.mjs';

type Handler = (event: Record<string, unknown>) => void;
const ORIGIN = 'https://notes.test';

/** Exécute le service worker généré avec un cache et un réseau simulés. */
const load = (base = '') => {
  const code = serviceWorker(base, ['index.html', '_next/static/a.js', 'favicon.png'], 'v2');
  const on: Record<string, Handler> = {};
  const names = new Set(['portable-notes::v1', 'portable-notes:/dev:v1', 'autre']);
  const caches = {
    open: async (name: string) => {
      names.add(name);
      return { match: async (path: string) => `cache ${path}`, addAll: async () => {} };
    },
    keys: async () => [...names],
    delete: async (name: string) => names.delete(name),
  };
  const fetch = vi.fn();
  const self = { addEventListener: (t: string, h: Handler) => (on[t] = h), location: { origin: ORIGIN } };
  new Function('self', 'caches', 'fetch', code)(self, caches, fetch);

  const get = (path: string, method = 'GET') => {
    let response: Promise<unknown> | undefined;
    const url = path.startsWith('http') ? path : ORIGIN + path;
    on.fetch({ request: { url, method }, respondWith: (r: Promise<unknown>) => (response = r) });
    return response;
  };
  const activate = async () => {
    let done: unknown;
    on.activate({ waitUntil: (p: unknown) => (done = p) });
    await done;
  };
  return { get, activate, fetch, names };
};

describe('service worker', () => {
  it('sert la page du réseau quand il répond', async () => {
    const { get, fetch } = load();
    fetch.mockResolvedValue({ status: 200 });
    expect(await get('/')).toEqual({ status: 200 });
  });

  it('sert la page du cache sans réseau ou si le serveur est en panne', async () => {
    const { get, fetch } = load();
    fetch.mockRejectedValueOnce(new Error('hors ligne'));
    expect(await get('/')).toBe('cache /');
    fetch.mockResolvedValueOnce({ status: 503 });
    expect(await get('/')).toBe('cache /');
  });

  it('sert la page du cache si le réseau ne répond pas en 4 secondes', async () => {
    vi.useFakeTimers();
    const { get, fetch } = load();
    fetch.mockReturnValue(new Promise(() => {}));
    const response = get('/');
    await vi.advanceTimersByTimeAsync(4000);
    vi.useRealTimers();
    expect(await response).toBe('cache /');
  });

  it('sert les scripts du cache sans solliciter le réseau', async () => {
    const { get, fetch } = load();
    expect(await get('/_next/static/a.js')).toBe('cache /_next/static/a.js');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('ne touche ni à /dev/, ni aux autres sites, ni aux envois', () => {
    const { get } = load();
    expect(get('/dev/')).toBeUndefined();
    expect(get('/dev/_next/static/a.js')).toBeUndefined();
    expect(get('https://ailleurs.test/')).toBeUndefined();
    expect(get('/', 'POST')).toBeUndefined();
  });

  it("n'efface que ses propres anciens caches", async () => {
    const prod = load();
    await prod.activate();
    expect([...prod.names]).toEqual(['portable-notes:/dev:v1', 'autre']);
    const dev = load('/dev');
    await dev.activate();
    expect([...dev.names]).toEqual(['portable-notes::v1', 'autre']);
  });

  it('ne retient que les fichiers utiles', () => {
    const files = ['index.html', '_next/static/x.css', 'icon-192x192.png', '404.html', 'index.txt'];
    expect(files.filter(isNeededOffline)).toEqual(files.slice(0, 3));
  });
});
