/**
 * Último estado das telas para uso sem conexão.
 *
 * As respostas de leitura do Financeiro e da Lista de compras são guardadas no navegador
 * (localStorage, por usuário) e devolvidas quando a rede falha. Dados pessoais não entram no
 * CacheStorage do service worker. O logout apaga tudo (features/auth/privateClientData.js).
 */

export const SNAPSHOT_PREFIX = 'superapp_snapshot_v1:';
export const AUTH_CONFIG_KEY = `${SNAPSHOT_PREFIX}auth-config`;
export const SNAPSHOT_PATHS = ['/api/financeiro', '/api/lista-compras'];

const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ENTRY_CHARS = 1_000_000;
const MAX_ENTRIES = 40;
const GATEWAY_STATUSES = new Set([502, 503, 504]);

/** Chave estável de uma URL de leitura que pode ter snapshot; null para qualquer outra. */
export function snapshotPath(rawUrl, origin = 'http://snapshot.local') {
  let url;
  try { url = new URL(String(rawUrl), origin); } catch { return null; }
  if (!SNAPSHOT_PATHS.includes(url.pathname)) return null;
  const params = [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b));
  const query = new URLSearchParams(params).toString();
  return query ? `${url.pathname}?${query}` : url.pathname;
}

export function createSnapshotStore({ storage, now = Date.now, ttlMs = DEFAULT_TTL_MS, getUserId = () => null } = {}) {
  const read = (key) => {
    try {
      const entry = JSON.parse(storage.getItem(key));
      return entry && typeof entry === 'object' ? entry : null;
    } catch { return null; }
  };
  const keys = () => {
    const found = [];
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key && key.startsWith(SNAPSHOT_PREFIX) && key !== AUTH_CONFIG_KEY) found.push(key);
      }
    } catch { /* storage indisponível */ }
    return found;
  };
  const allowed = (entry) => {
    if (!entry || !Number.isFinite(entry.savedAt) || now() - entry.savedAt > ttlMs) return false;
    const uid = getUserId();
    return !uid || !entry.uid || entry.uid === uid;
  };
  return {
    save(url, data) {
      const path = snapshotPath(url);
      if (!path) return false;
      let payload;
      try { payload = JSON.stringify({ savedAt: now(), uid: getUserId() || null, data }); } catch { return false; }
      if (payload.length > MAX_ENTRY_CHARS) return false;
      try {
        storage.setItem(SNAPSHOT_PREFIX + path, payload);
        const all = keys().map((key) => ({ key, savedAt: read(key)?.savedAt || 0 })).sort((a, b) => a.savedAt - b.savedAt);
        all.slice(0, Math.max(0, all.length - MAX_ENTRIES)).forEach(({ key }) => storage.removeItem(key));
        return true;
      } catch { return false; }
    },
    load(url) {
      const path = snapshotPath(url);
      if (!path) return null;
      const entry = read(SNAPSHOT_PREFIX + path);
      return allowed(entry) ? { data: entry.data, savedAt: entry.savedAt } : null;
    },
    /** Todos os snapshots válidos: usado pela tela offline. */
    list() {
      return keys()
        .map((key) => ({ path: key.slice(SNAPSHOT_PREFIX.length), entry: read(key) }))
        .filter(({ entry }) => allowed(entry))
        .map(({ path, entry }) => ({ path, data: entry.data, savedAt: entry.savedAt }));
    },
    clear() { keys().forEach((key) => storage.removeItem(key)); },
  };
}

const isNetworkFailure = (error) => Boolean(error) && error.name !== 'AbortError' && (error instanceof TypeError || error.name === 'TypeError');

/**
 * Envolve um fetch: leituras de snapshotPath() guardam a última resposta boa e a devolvem
 * quando a rede falha (ou o servidor responde 502/503/504). Qualquer outra chamada passa direto.
 * onStatus({ offline, savedAt }) avisa a interface.
 */
export function createOfflineFetch({ fetchImpl, store, onStatus = () => {}, ResponseCtor = globalThis.Response }) {
  const asSnapshotResponse = (snapshot) => new ResponseCtor(JSON.stringify(snapshot.data), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'X-Superapp-Snapshot': new Date(snapshot.savedAt).toISOString() },
  });
  return async function offlineAwareFetch(input, init) {
    const url = typeof input === 'string' ? input : input?.url;
    const method = String(init?.method || (typeof input === 'object' && input?.method) || 'GET').toUpperCase();
    if (method !== 'GET' || !snapshotPath(url, globalThis.location?.origin)) return fetchImpl(input, init);
    let response;
    try {
      response = await fetchImpl(input, init);
    } catch (error) {
      const snapshot = isNetworkFailure(error) ? store.load(url) : null;
      if (!snapshot) throw error;
      onStatus({ offline: true, savedAt: snapshot.savedAt });
      return asSnapshotResponse(snapshot);
    }
    if (GATEWAY_STATUSES.has(response.status)) {
      const snapshot = store.load(url);
      if (snapshot) {
        onStatus({ offline: true, savedAt: snapshot.savedAt });
        return asSnapshotResponse(snapshot);
      }
      return response;
    }
    if (response.ok) {
      onStatus({ offline: false });
      response.clone().json().then((data) => store.save(url, data)).catch(() => {});
    }
    return response;
  };
}

/** A configuração pública de login é guardada para abrir o app sem rede com a sessão já salva. */
export function saveAuthConfig(storage, config) {
  if (!config || config.offlineMode || config.authMode === 'fixed') return;
  try { storage.setItem(AUTH_CONFIG_KEY, JSON.stringify(config)); } catch { /* sem espaço ou bloqueado */ }
}

export function loadAuthConfig(storage) {
  try {
    const config = JSON.parse(storage.getItem(AUTH_CONFIG_KEY));
    return config && typeof config === 'object' && config.url && config.anonKey ? config : null;
  } catch { return null; }
}

const newestBy = (entries, predicate) => entries.filter(predicate).sort((a, b) => b.savedAt - a.savedAt)[0] || null;

/** Resume o que a tela offline mostra, a partir dos snapshots guardados. */
export function buildOfflineSummary(entries) {
  const summary = { lista: null, financeiro: null };
  const lista = newestBy(entries, ({ path, data }) => path.startsWith('/api/lista-compras') && Array.isArray(data?.rows ?? data?.itens));
  if (lista) {
    const rows = lista.data.rows ?? lista.data.itens;
    const done = (row) => row?.comprado === true || row?.comprado === 1 || row?.comprado === '1' || String(row?.comprado).toLowerCase() === 'true';
    const ordered = [...rows].sort((a, b) => (Number(a?.posicao) || 0) - (Number(b?.posicao) || 0) || (Number(a?.id) || 0) - (Number(b?.id) || 0));
    summary.lista = {
      savedAt: lista.savedAt,
      pendentes: ordered.filter((row) => !done(row)).map((row) => ({ item: String(row.item || ''), quantidade: Number(row.quantidade || 1) })),
      marcados: ordered.filter(done).length,
    };
  }
  const fin = newestBy(entries, ({ path, data }) => path.startsWith('/api/financeiro') && Array.isArray(data?.tabelas?.despesas_fixas));
  if (fin) {
    const fixas = fin.data.tabelas.despesas_fixas;
    const paid = (row) => String(row?.status || 'pendente').toLowerCase() === 'pago';
    const pick = (row) => ({ descricao: String(row.descricao || ''), valor: Number(row.valor || 0) });
    summary.financeiro = {
      savedAt: fin.savedAt,
      mes: String(fin.data.mes_ano || ''),
      dashboard: fin.data.dashboard || null,
      pendentes: fixas.filter((row) => !paid(row)).map(pick),
      pagas: fixas.filter(paid).map(pick),
    };
  }
  return summary;
}
