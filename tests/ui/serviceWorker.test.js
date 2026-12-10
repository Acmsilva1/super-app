import { beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const source = fs.readFileSync(path.resolve(import.meta.dirname, '../../sw.js'), 'utf8');
const ORIGIN = 'https://app.test';

/** Cache em memória no formato mínimo da Cache API. */
function fakeCaches() {
  const stores = new Map();
  const keyOf = (request) => (typeof request === 'string' ? new URL(request, ORIGIN).href : request.url);
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return {
      put: async (request, response) => { store.set(keyOf(request), response); },
      add: async (request) => {
        const response = await sandbox.fetch(request);
        if (!response.ok) throw new TypeError('bad status');
        store.set(keyOf(request), response);
      },
      keys: async () => [...store.keys()],
    };
  };
  return {
    stores,
    open,
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    match: async (request) => {
      for (const store of stores.values()) {
        const hit = store.get(keyOf(request));
        if (hit) return hit.clone();
      }
      return undefined;
    },
  };
}

let sandbox; let listeners; let network; let log;

function load() {
  listeners = {};
  log = [];
  const caches = fakeCaches();
  sandbox = {
    URL, Response, Promise, Set, Map, console,
    // No navegador, Request aceita caminho relativo; no Node é preciso a origem.
    Request: class extends Request { constructor(input, init) { super(typeof input === 'string' ? new URL(input, ORIGIN).href : input, init); } },
    location: { origin: ORIGIN },
    caches,
    fetch: vi.fn(async (input) => {
      const request = typeof input === 'string' ? new Request(new URL(input, ORIGIN)) : input;
      const url = new URL(request.url);
      log.push(url.pathname + url.search);
      const handler = network[url.pathname];
      if (!handler) return new Response('nao achei', { status: 404 });
      if (handler === 'down') throw new TypeError('Failed to fetch');
      return new Response(handler, { status: 200 });
    }),
    self: {
      addEventListener: (name, fn) => { listeners[name] = fn; },
      skipWaiting: vi.fn(),
      clients: { claim: vi.fn(async () => {}) },
    },
  };
  sandbox.self.location = sandbox.location;
  vm.createContext(sandbox);
  vm.runInContext(`${source}\nthis.__api = { shellAssetsFromHtml, strategyFor, ESSENTIAL_ASSETS, CACHE_NAME };`, sandbox);
  return sandbox.__api;
}

function dispatch(name, extra = {}) {
  const waits = [];
  let responded;
  const event = { waitUntil: (p) => waits.push(p), respondWith: (p) => { responded = p; }, ...extra };
  listeners[name](event);
  return { event, responded, settle: () => Promise.all(waits) };
}

const get = (pathname, mode = 'no-cors') => {
  const request = new Request(`${ORIGIN}${pathname}`);
  return { request: Object.defineProperty(request, 'mode', { value: mode }) };
};

const SHELL_HTML = `<!doctype html><html><head>
<script src="/components/error-reporter.js"></script>
<link rel="stylesheet" href="/assets/index-AbCd1234.css">
<link rel="stylesheet" href="/styles/bank-theme.css?v=1">
<script type="module" crossorigin src="/assets/index-Dpk_fjLr.js"></script>
<link rel="modulepreload" href="/assets/saude-DdB_uaqA.js">
<link rel="preload" as="image" href="/assets/home-1024-v1-CjGDItX5.webp">
<link rel="manifest" href="/manifest.json">
<link href="https://fonts.googleapis.com/css2?family=X" rel="stylesheet">
<link rel="preconnect" href="//cdn.example.com/x.js">
<a href="/api/financeiro">x</a><a href="#top">y</a>
</head></html>`;

beforeEach(() => {
  network = {
    '/': SHELL_HTML,
    '/offline.html': '<p>offline</p>',
    '/styles/offline.css': 'x', '/features/app/offlineScreen.js': 'x', '/features/app/offlineData.js': 'x',
    '/components/vendor/supabase.js': 'x', '/manifest.json': '{}', '/icon-192.png': 'x', '/icon-512.png': 'x',
    '/backgrounds/home-640-v1.webp': 'x', '/backgrounds/home-1024-v1.webp': 'x',
    '/components/error-reporter.js': 'x', '/assets/index-AbCd1234.css': 'x', '/styles/bank-theme.css': 'x',
    '/assets/index-Dpk_fjLr.js': 'x', '/assets/saude-DdB_uaqA.js': 'x', '/assets/home-1024-v1-CjGDItX5.webp': 'x',
  };
});

describe('service worker: estratégias', () => {
  it('escolhe a estratégia certa para cada tipo de arquivo', () => {
    const { strategyFor } = load();
    expect(strategyFor('/api/financeiro', 'cors')).toBe('api');
    expect(strategyFor('/app-version.json', 'cors')).toBe('network');
    expect(strategyFor('/', 'navigate')).toBe('html');
    expect(strategyFor('/offline.html', 'no-cors')).toBe('html');
    expect(strategyFor('/assets/index-AbCd1234.js', 'cors')).toBe('immutable');
    expect(strategyFor('/components/motion.js', 'cors')).toBe('network-first');
    expect(strategyFor('/styles/bank-theme.css', 'no-cors')).toBe('revalidate');
    expect(strategyFor('/icon-192.png', 'no-cors')).toBe('revalidate');
    expect(strategyFor('/backup.sql', 'no-cors')).toBe('network');
  });

  it('lê do HTML só os arquivos do próprio site que formam o shell', () => {
    const { shellAssetsFromHtml } = load();
    const found = shellAssetsFromHtml(SHELL_HTML);
    expect(found).toEqual(expect.arrayContaining([
      '/components/error-reporter.js', '/assets/index-AbCd1234.css', '/styles/bank-theme.css?v=1',
      '/assets/index-Dpk_fjLr.js', '/assets/saude-DdB_uaqA.js', '/assets/home-1024-v1-CjGDItX5.webp', '/manifest.json',
    ]));
    expect(found.some((url) => url.startsWith('/api/') || url.startsWith('//') || url.startsWith('http') || url.startsWith('#'))).toBe(false);
    expect(shellAssetsFromHtml(null)).toEqual([]);
  });
});

describe('service worker: instalação e ativação', () => {
  it('guarda o shell, os pacotes com hash e as telas offline na instalação', async () => {
    const api = load();
    const { settle } = dispatch('install');
    await settle();
    const cached = [...sandbox.caches.stores.get(api.CACHE_NAME).keys()].map((key) => new URL(key).pathname + new URL(key).search);
    expect(cached).toEqual(expect.arrayContaining(['/', '/offline.html', '/assets/index-Dpk_fjLr.js', '/assets/saude-DdB_uaqA.js', '/assets/index-AbCd1234.css', '/styles/bank-theme.css?v=1', '/features/app/offlineScreen.js']));
    expect(sandbox.self.skipWaiting).not.toHaveBeenCalled();
  });

  it('a instalação não falha sem rede', async () => {
    load();
    network = {};
    sandbox.fetch.mockImplementation(async () => { throw new TypeError('Failed to fetch'); });
    await expect(dispatch('install').settle()).resolves.toBeDefined();
  });

  it('só ativa a nova versão quando o app pede (SKIP_WAITING) e limpa caches antigos', async () => {
    const api = load();
    dispatch('message', { data: { type: 'OUTRA' } });
    expect(sandbox.self.skipWaiting).not.toHaveBeenCalled();
    dispatch('message', { data: { type: 'SKIP_WAITING' } });
    expect(sandbox.self.skipWaiting).toHaveBeenCalledOnce();
    await sandbox.caches.open('superapp-antigo');
    await sandbox.caches.open('outro-site');
    await sandbox.caches.open(api.CACHE_NAME);
    await dispatch('activate').settle();
    expect([...sandbox.caches.stores.keys()].sort()).toEqual(['outro-site', api.CACHE_NAME].sort());
    expect(sandbox.self.clients.claim).toHaveBeenCalled();
  });
});

describe('service worker: respostas', () => {
  it('HTML: rede primeiro, guarda o shell e usa o guardado quando a rede cai', async () => {
    load();
    await dispatch('install').settle();
    network['/'] = '<html>novo</html>';
    const online = dispatch('fetch', get('/', 'navigate'));
    expect(await (await online.responded).text()).toBe('<html>novo</html>');
    await new Promise((resolve) => setTimeout(resolve));
    network['/'] = 'down';
    const offline = dispatch('fetch', get('/', 'navigate'));
    expect(await (await offline.responded).text()).toBe('<html>novo</html>');
    network['/qualquer-rota'] = 'down';
    const other = dispatch('fetch', get('/qualquer-rota', 'navigate'));
    expect(await (await other.responded).text()).toBe('<html>novo</html>');
  });

  it('abrir /offline.html sem rede mostra a própria tela offline, não o shell', async () => {
    load();
    await dispatch('install').settle();
    network['/offline.html'] = 'down';
    network['/'] = 'down';
    const page = dispatch('fetch', get('/offline.html', 'navigate'));
    expect(await (await page.responded).text()).toBe('<p>offline</p>');
  });

  it('sem shell guardado, a navegação offline cai na tela offline.html', async () => {
    load();
    const cache = await sandbox.caches.open('superapp-x');
    await cache.put('/offline.html', new Response('<p>offline</p>'));
    network['/'] = 'down';
    const offline = dispatch('fetch', get('/', 'navigate'));
    expect(await (await offline.responded).text()).toBe('<p>offline</p>');
  });

  it('/assets/ com hash: lê do cache sem ir à rede e guarda na primeira vez', async () => {
    load();
    network['/assets/novo-Zz9Yy8Xx.js'] = 'codigo';
    const first = dispatch('fetch', get('/assets/novo-Zz9Yy8Xx.js'));
    expect(await (await first.responded).text()).toBe('codigo');
    await new Promise((resolve) => setTimeout(resolve));
    log.length = 0;
    const second = dispatch('fetch', get('/assets/novo-Zz9Yy8Xx.js'));
    expect(await (await second.responded).text()).toBe('codigo');
    expect(log).toEqual([]);
  });

  it('CSS e imagens: responde na hora com o guardado e atualiza em segundo plano', async () => {
    const api = load();
    const cache = await sandbox.caches.open(api.CACHE_NAME);
    await cache.put(`${ORIGIN}/styles/bank-theme.css`, new Response('velho'));
    network['/styles/bank-theme.css'] = 'novo';
    const hit = dispatch('fetch', get('/styles/bank-theme.css'));
    expect(await (await hit.responded).text()).toBe('velho');
    await hit.settle();
    await new Promise((resolve) => setTimeout(resolve));
    const next = dispatch('fetch', get('/styles/bank-theme.css'));
    expect(await (await next.responded).text()).toBe('novo');
  });

  it('CSS sem guardado vai à rede; sem rede e sem guardado devolve erro', async () => {
    load();
    const ok = dispatch('fetch', get('/icon-192.png'));
    expect((await ok.responded).status).toBe(200);
    network['/icon-512.png'] = 'down';
    const fail = dispatch('fetch', get('/icon-512.png'));
    expect((await fail.responded).type).toBe('error');
  });

  it('JS sem hash: rede primeiro (nunca módulo velho online) e guardado só como reserva offline', async () => {
    load();
    network['/components/motion.js'] = 'v1';
    expect(await (await dispatch('fetch', get('/components/motion.js')).responded).text()).toBe('v1');
    await new Promise((resolve) => setTimeout(resolve));
    network['/components/motion.js'] = 'v2';
    expect(await (await dispatch('fetch', get('/components/motion.js')).responded).text()).toBe('v2');
    await new Promise((resolve) => setTimeout(resolve));
    network['/components/motion.js'] = 'down';
    expect(await (await dispatch('fetch', get('/components/motion.js')).responded).text()).toBe('v2');
  });

  it('API, versão do app e rotas desconhecidas nunca entram no cache', async () => {
    const api = load();
    for (const route of ['/api/financeiro?x=1', '/app-version.json', '/dados-pessoais.json']) {
      network[route.split('?')[0]] = 'dados';
      const result = dispatch('fetch', get(route));
      expect(await (await result.responded).text()).toBe('dados');
    }
    await new Promise((resolve) => setTimeout(resolve));
    const cache = sandbox.caches.stores.get(api.CACHE_NAME);
    expect(cache === undefined || [...cache.keys()].every((key) => !/api|app-version|dados/.test(key))).toBe(true);
  });

  it('ignora outros sites e métodos que não são GET', () => {
    load();
    const post = dispatch('fetch', { request: new Request(`${ORIGIN}/api/x`, { method: 'POST', body: '{}' }) });
    expect(post.responded).toBeUndefined();
    const cross = dispatch('fetch', { request: new Request('https://cdn.outro.com/lib.js') });
    expect(cross.responded).toBeUndefined();
  });
});
