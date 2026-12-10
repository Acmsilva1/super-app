/** Financeiro, camada de validação: parse e normalização de entrada (sem banco, sem HTTP). */


export function normalizeDate(dateLike) {
  const s = String(dateLike || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

export function replicationOptionsFromPayload(payload = {}) {
  const contaFixa = payload.conta_fixa === true;
  const pt = Number(payload.parcela_total);
  const pa = Number(payload.parcela_atual);
  const hasParcelas = Number.isFinite(pt) && Number.isFinite(pa) && pt >= 1 && pa >= 1;
  return {
    contaFixa,
    parcelaAtual: hasParcelas ? pa : null,
    parcelaTotal: hasParcelas ? pt : null,
    serieId: payload.serie_id || null,
  };
}

export function parseReplicarFuturoFlag(body = {}) {
  return body.replicar_futuro === true || body.replicar_futuro === 'true';
}

export const FINANCEIRO_PAGE_SIZE = 50;

export function normalizeFinanceiroSection(value) {
  const section = String(value || '').trim().toLowerCase();
  return ['data', 'poupanca'].includes(section) ? section : '';
}

export function parseFinanceiroPage(query = {}) {
  const page = Math.max(1, Math.min(10000, Number.parseInt(String(query.page || '1'), 10) || 1));
  const limit = Math.max(10, Math.min(100, Number.parseInt(String(query.limit || FINANCEIRO_PAGE_SIZE), 10) || FINANCEIRO_PAGE_SIZE));
  return { page, limit, from: (page - 1) * limit, to: page * limit };
}
