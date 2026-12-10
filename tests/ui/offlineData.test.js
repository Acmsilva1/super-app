// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUTH_CONFIG_KEY, buildOfflineSummary, createOfflineFetch, createSnapshotStore, loadAuthConfig, saveAuthConfig, snapshotPath,
} from '../../features/app/offlineData.js';
import { installOfflineBanner, offlineMessage } from '../../features/app/offlineBanner.js';
import { renderOfflineScreen } from '../../features/app/offlineScreen.js';

function memoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

describe('snapshotPath', () => {
  it('só aceita leituras do Financeiro e da Lista de compras e normaliza a query', () => {
    expect(snapshotPath('/api/financeiro?secao=data&mes_ano=2026-12')).toBe('/api/financeiro?mes_ano=2026-12&secao=data');
    expect(snapshotPath('/api/lista-compras')).toBe('/api/lista-compras');
    expect(snapshotPath('/api/saude')).toBeNull();
    expect(snapshotPath('/api/financeiro/extra')).toBeNull();
    expect(snapshotPath('https://outro.site/api/financeiro')).toBe('/api/financeiro');
  });
});

describe('createSnapshotStore', () => {
  let storage; let clock; let uid;
  const make = () => createSnapshotStore({ storage, now: () => clock, ttlMs: 1000, getUserId: () => uid });
  beforeEach(() => { storage = memoryStorage(); clock = 10_000; uid = 'u1'; });

  it('guarda e devolve o último estado com a hora do salvamento', () => {
    const store = make();
    expect(store.save('/api/lista-compras', { rows: [1] })).toBe(true);
    expect(store.load('/api/lista-compras')).toEqual({ data: { rows: [1] }, savedAt: 10_000 });
    expect(store.load('/api/financeiro')).toBeNull();
  });

  it('expira, separa usuários e ignora URLs fora da lista', () => {
    const store = make();
    store.save('/api/lista-compras', { rows: [] });
    clock += 1001;
    expect(store.load('/api/lista-compras')).toBeNull();
    clock = 10_000;
    uid = 'u2';
    expect(store.load('/api/lista-compras')).toBeNull();
    expect(store.save('/api/saude', {})).toBe(false);
  });

  it('recusa entradas muito grandes e limita a quantidade guardada', () => {
    const store = make();
    expect(store.save('/api/lista-compras', { blob: 'x'.repeat(1_000_001) })).toBe(false);
    for (let i = 0; i < 45; i++) { clock += 1; store.save(`/api/financeiro?mes_ano=2026-${i}`, { i }); }
    expect(store.list().length).toBe(40);
    expect(store.load('/api/financeiro?mes_ano=2026-0')).toBeNull();
    store.clear();
    expect(store.list()).toEqual([]);
  });

  it('não quebra com JSON inválido no armazenamento', () => {
    const store = make();
    storage.setItem('superapp_snapshot_v1:/api/lista-compras', '{quebrado');
    expect(store.load('/api/lista-compras')).toBeNull();
    expect(store.list()).toEqual([]);
  });
});

describe('createOfflineFetch', () => {
  const body = { rows: [{ id: 1, item: 'Arroz' }] };
  const okResponse = () => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  let store; let onStatus;
  beforeEach(() => { store = createSnapshotStore({ storage: memoryStorage() }); onStatus = vi.fn(); });

  it('guarda a resposta boa e devolve o mesmo corpo', async () => {
    const fetchImpl = vi.fn(async () => okResponse());
    const wrapped = createOfflineFetch({ fetchImpl, store, onStatus });
    const response = await wrapped('/api/lista-compras');
    expect(await response.json()).toEqual(body);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.load('/api/lista-compras').data).toEqual(body);
    expect(onStatus).toHaveBeenCalledWith({ offline: false });
  });

  it('sem rede, devolve o último estado salvo e avisa a interface', async () => {
    store.save('/api/lista-compras', body);
    const fetchImpl = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    const wrapped = createOfflineFetch({ fetchImpl, store, onStatus });
    const response = await wrapped('/api/lista-compras');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(body);
    expect(response.headers.get('X-Superapp-Snapshot')).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(onStatus).toHaveBeenCalledWith({ offline: true, savedAt: expect.any(Number) });
  });

  it('usa o salvo também quando o servidor responde 502/503/504', async () => {
    store.save('/api/lista-compras', body);
    const wrapped = createOfflineFetch({ fetchImpl: async () => new Response('x', { status: 503 }), store, onStatus });
    expect(await (await wrapped('/api/lista-compras')).json()).toEqual(body);
  });

  it('sem nada salvo, mantém o erro original e as respostas 4xx/5xx comuns', async () => {
    const error = new TypeError('Failed to fetch');
    const wrapped = createOfflineFetch({ fetchImpl: async () => { throw error; }, store, onStatus });
    await expect(wrapped('/api/lista-compras')).rejects.toBe(error);
    const forbidden = createOfflineFetch({ fetchImpl: async () => new Response('no', { status: 403 }), store, onStatus });
    expect((await forbidden('/api/lista-compras')).status).toBe(403);
    const gateway = createOfflineFetch({ fetchImpl: async () => new Response('no', { status: 502 }), store, onStatus });
    expect((await gateway('/api/lista-compras')).status).toBe(502);
  });

  it('não interfere em escritas, outras APIs nem em erros que não são de rede', async () => {
    store.save('/api/lista-compras', body);
    const calls = [];
    const fetchImpl = vi.fn(async (input, init) => { calls.push([input, init?.method]); throw new TypeError('offline'); });
    const wrapped = createOfflineFetch({ fetchImpl, store, onStatus });
    await expect(wrapped('/api/lista-compras', { method: 'POST' })).rejects.toThrow('offline');
    await expect(wrapped('/api/saude')).rejects.toThrow('offline');
    const abort = Object.assign(new Error('abort'), { name: 'AbortError' });
    const aborting = createOfflineFetch({ fetchImpl: async () => { throw abort; }, store, onStatus });
    await expect(aborting('/api/lista-compras')).rejects.toBe(abort);
    expect(onStatus).not.toHaveBeenCalled();
  });
});

describe('configuração de login guardada', () => {
  it('guarda só configuração pública do Supabase e ignora modo local/fixo', () => {
    const storage = memoryStorage();
    saveAuthConfig(storage, { offlineMode: true, fakeToken: 'x' });
    saveAuthConfig(storage, { authMode: 'fixed', user: {} });
    expect(storage.getItem(AUTH_CONFIG_KEY)).toBeNull();
    saveAuthConfig(storage, { url: 'https://p.supabase.co', anonKey: 'anon' });
    expect(loadAuthConfig(storage)).toEqual({ url: 'https://p.supabase.co', anonKey: 'anon' });
    storage.setItem(AUTH_CONFIG_KEY, '{"url":"x"}');
    expect(loadAuthConfig(storage)).toBeNull();
  });

  it('a configuração não aparece na lista de snapshots', () => {
    const storage = memoryStorage();
    saveAuthConfig(storage, { url: 'https://p.supabase.co', anonKey: 'anon' });
    expect(createSnapshotStore({ storage }).list()).toEqual([]);
  });
});

describe('tela offline', () => {
  const entries = [
    { path: '/api/lista-compras', savedAt: 1_700_000_000_000, data: { rows: [
      { id: 2, item: 'Banana <b>', quantidade: 3, posicao: 2, comprado: false },
      { id: 1, item: 'Arroz', posicao: 1, comprado: 'f' },
      { id: 3, item: 'Leite', posicao: 3, comprado: true },
    ] } },
    { path: '/api/financeiro?mes_ano=2026-12&secao=data', savedAt: 1_700_000_100_000, data: { mes_ano: '2026-12', tabelas: { despesas_fixas: [
      { id: 1, descricao: 'Aluguel', valor: 1500, status: 'pendente' },
      { id: 2, descricao: 'Internet', valor: 120, status: 'pago' },
    ] } } },
    { path: '/api/financeiro?mes_ano=2026-12&secao=poupanca', savedAt: 1_700_000_200_000, data: { poupanca: {} } },
  ];

  it('resume a lista e as despesas fixas mais recentes', () => {
    const summary = buildOfflineSummary(entries);
    expect(summary.lista.pendentes).toEqual([{ item: 'Arroz', quantidade: 1 }, { item: 'Banana <b>', quantidade: 3 }]);
    expect(summary.lista.marcados).toBe(1);
    expect(summary.financeiro).toMatchObject({ mes: '2026-12', pendentes: [{ descricao: 'Aluguel', valor: 1500 }], pagas: [{ descricao: 'Internet', valor: 120 }] });
    expect(buildOfflineSummary([])).toEqual({ lista: null, financeiro: null });
  });

  it('desenha com texto puro: nada de HTML vindo dos dados', () => {
    document.body.innerHTML = `<main><p data-offline-empty>vazio</p><p data-offline-note hidden>nota</p>
      <section data-offline-lista hidden></section><section data-offline-financeiro hidden></section></main>`;
    expect(renderOfflineScreen(document.body, buildOfflineSummary(entries))).toBe(true);
    expect(document.querySelector('[data-offline-lista]').hidden).toBe(false);
    expect(document.querySelector('[data-offline-lista] li:nth-child(2) span').textContent).toBe('Banana <b>');
    expect(document.querySelector('[data-offline-lista] b')).toBeNull();
    expect(document.querySelector('[data-offline-financeiro]').textContent).toContain('Aluguel');
    expect(document.querySelector('[data-offline-empty]').hidden).toBe(true);
    expect(renderOfflineScreen(document.body, { lista: null, financeiro: null })).toBe(false);
  });
});

describe('aviso de conexão', () => {
  it('aparece com os dados salvos e some quando a conexão volta, chamando onReconnect uma vez', () => {
    document.body.innerHTML = '';
    const onReconnect = vi.fn();
    const ui = installOfflineBanner({ onReconnect });
    expect(ui.banner.hidden).toBe(true);
    window.dispatchEvent(new CustomEvent('superapp:connection', { detail: { offline: true, savedAt: Date.UTC(2026, 11, 10, 17, 32) } }));
    expect(ui.banner.hidden).toBe(false);
    expect(ui.banner.textContent).toContain('10/12 às 14:32');
    expect(ui.banner.getAttribute('role')).toBe('status');
    window.dispatchEvent(new Event('online'));
    window.dispatchEvent(new CustomEvent('superapp:connection', { detail: { offline: false } }));
    expect(ui.banner.hidden).toBe(true);
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it('tocar no aviso o esconde sem perder o estado offline; voltar online reinicia', () => {
    document.body.innerHTML = '';
    const onReconnect = vi.fn();
    const ui = installOfflineBanner({ onReconnect });
    ui.show(1);
    ui.banner.click();
    expect(ui.banner.hidden).toBe(true);
    ui.show(2);
    expect(ui.banner.hidden).toBe(true);
    expect(ui.isVisible()).toBe(true);
    ui.hide();
    expect(onReconnect).toHaveBeenCalledTimes(1);
    ui.show(3);
    expect(ui.banner.hidden).toBe(false);
  });

  it('sem hora salva, usa a mensagem curta', () => {
    expect(offlineMessage()).toBe('Sem conexão. Alterações ficam indisponíveis.');
  });
});
