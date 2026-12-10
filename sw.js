/**
 * Service Worker - SUPERAPP PWA
 * CACHE_VERSION é atualizado a cada deploy (scripts/sync-app-version.cjs) e invalida o cache.
 *
 * Estratégias:
 * - Shell do app (HTML + pacotes com hash): guardado na instalação; o HTML é rede-primeiro e cai
 *   no shell guardado quando não há conexão.
 * - /assets/ (nome com hash, imutável): cache primeiro.
 * - CSS, imagens, ícones e fontes: stale-while-revalidate.
 * - JS sem hash: rede primeiro, cache só como reserva offline (nunca serve módulo velho online).
 * - /api/ e /app-version.json: sempre rede. Dados pessoais nunca entram no CacheStorage;
 *   o último estado das telas fica no próprio app (features/app/offlineData.js).
 */
const CACHE_VERSION = 'app-1.10.3-202612101606';
const CACHE_NAME = 'superapp-' + CACHE_VERSION;
const SHELL_URL = '/';
const OFFLINE_URL = '/offline.html';

const ESSENTIAL_ASSETS = [
  OFFLINE_URL,
  '/styles/offline.css',
  '/features/app/offlineScreen.js',
  '/features/app/offlineData.js',
  '/components/vendor/supabase.js',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/backgrounds/home-640-v1.webp',
  '/backgrounds/home-1024-v1.webp'
];

const SHELL_PREFIXES = ['/assets/', '/styles/', '/components/', '/features/', '/backgrounds/', '/lib/'];
const SHELL_FILES = ['/manifest.json', '/icon-192.png', '/icon-512.png'];

/** Caminhos do mesmo site citados em src/href do HTML: o que o shell precisa para abrir offline. */
function shellAssetsFromHtml(html) {
  const found = new Set();
  const pattern = /\b(?:src|href)\s*=\s*"(\/[^"#\s]*)"/gi;
  let match;
  while ((match = pattern.exec(String(html || ''))) !== null) {
    const value = match[1];
    if (value.startsWith('//')) continue;
    const pathname = value.split('?')[0];
    if (SHELL_FILES.includes(pathname) || SHELL_PREFIXES.some((prefix) => pathname.startsWith(prefix))) found.add(value);
  }
  return [...found];
}

/** Decide a estratégia de cache de um GET do mesmo site. */
function strategyFor(pathname, mode) {
  if (pathname.startsWith('/api/')) return 'api';
  const isHtml = mode === 'navigate' || pathname === '/' || pathname.endsWith('.html');
  if (isHtml) return 'html';
  if (pathname.startsWith('/assets/')) return 'immutable';
  if (pathname.endsWith('.js') || pathname.endsWith('.mjs')) return 'network-first';
  const isPublicAsset = pathname.startsWith('/backgrounds/') || pathname.startsWith('/styles/') ||
    /\.(?:png|ico|woff2?|webp|svg)$/.test(pathname) || pathname === '/manifest.json';
  return isPublicAsset ? 'revalidate' : 'network'; // inclui /app-version.json: sempre rede, sem cache
}

async function precacheShell(cache) {
  await Promise.allSettled(ESSENTIAL_ASSETS.map((url) => cache.add(url)));
  try {
    const response = await fetch(SHELL_URL, { cache: 'reload' });
    if (!response || !response.ok) return;
    const html = await response.clone().text();
    await cache.put(SHELL_URL, response);
    await Promise.allSettled(shellAssetsFromHtml(html).map((url) => cache.add(new Request(url, { cache: 'reload' }))));
  } catch (_err) { /* sem rede na instalação: o shell é guardado na próxima versão */ }
}

async function cachePut(request, response) {
  if (!response || !response.ok) return;
  const cache = await caches.open(CACHE_NAME);
  await cache.put(request, response);
}

async function htmlResponse(request) {
  try {
    const response = await fetch(request);
    const url = new URL(request.url);
    if (response && response.ok && (url.pathname === '/' || url.pathname === '/index.html')) {
      cachePut(SHELL_URL, response.clone()).catch(() => {});
    }
    return response;
  } catch (_err) {
    if (new URL(request.url).pathname === OFFLINE_URL) {
      const page = await caches.match(request);
      if (page) return page;
    }
    if (request.mode === 'navigate') {
      const shell = await caches.match(SHELL_URL);
      if (shell) return shell;
    }
    return (await caches.match(request)) || (await caches.match(OFFLINE_URL)) || Response.error();
  }
}

async function immutableResponse(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  cachePut(request, response.clone()).catch(() => {});
  return response;
}

async function networkFirstResponse(request) {
  try {
    const response = await fetch(request);
    cachePut(request, response.clone()).catch(() => {});
    return response;
  } catch (_err) {
    return (await caches.match(request)) || Response.error();
  }
}

function revalidateResponse(request, event) {
  const refresh = fetch(request).then((response) => {
    cachePut(request, response.clone()).catch(() => {});
    return response;
  });
  return caches.match(request).then((cached) => {
    if (cached) {
      refresh.catch(() => {});
      if (event && typeof event.waitUntil === 'function') event.waitUntil(refresh.catch(() => {}));
      return cached;
    }
    return refresh.catch(() => Response.error());
  });
}

self.addEventListener('install', (event) => {
  // Sem skipWaiting aqui: a UI mostra "Nova versão disponível" e só ativa o worker
  // quando o usuário toca em Atualizar agora.
  event.waitUntil(caches.open(CACHE_NAME).then(precacheShell));
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('superapp-') && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;
  if (event.request.method !== 'GET') return;

  const strategy = strategyFor(url.pathname, event.request.mode);
  if (strategy === 'html') event.respondWith(htmlResponse(event.request));
  else if (strategy === 'immutable') event.respondWith(immutableResponse(event.request));
  else if (strategy === 'network-first') event.respondWith(networkFirstResponse(event.request));
  else if (strategy === 'revalidate') event.respondWith(revalidateResponse(event.request, event));
  else if (strategy === 'api') event.respondWith(fetch(event.request));
  else event.respondWith(fetch(event.request, { cache: 'no-store' }));
});
