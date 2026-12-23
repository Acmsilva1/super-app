import { parseMesAno } from './financeiroService.js';

/** @param {string} mesAno YYYY-MM */
export function mesAnoFromRow(row) {
  const raw = String(row?.created_at || '').slice(0, 7);
  return /^\d{4}-\d{2}$/.test(raw) ? raw : '';
}

function monthIndexFromMesAno(mesAno) {
  const { ano, mes } = parseMesAno(mesAno);
  return ano * 12 + (mes - 1);
}

function mesAnoFromMonthIndex(idx) {
  const ano = Math.floor(idx / 12);
  const mes = (idx % 12) + 1;
  return `${ano}-${String(mes).padStart(2, '0')}`;
}

function extractBrazilDateTimeParts(dateLike) {
  if (!dateLike) return null;
  const d = new Date(dateLike);
  if (Number.isNaN(d.getTime())) return null;
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(d);
  const map = {};
  parts.forEach((p) => { map[p.type] = p.value; });
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

/** Mês civil atual (YYYY-MM) no fuso America/Sao_Paulo. */
export function currentMesAnoBrazil(now = new Date()) {
  const parts = extractBrazilDateTimeParts(now);
  if (!parts) {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  return `${parts.year}-${String(parts.month).padStart(2, '0')}`;
}

/**
 * Replicação opt-in de conta fixa só é permitida no mês atual ou em meses futuros (mesAno >= mesAtual).
 * Meses passados alteram apenas aquele mês, preservando o mês atual e os futuros.
 */
export function canReplicateContaFixaForMes(mesAno, currentMesAno = currentMesAnoBrazil()) {
  const target = String(mesAno || '').trim();
  const current = String(currentMesAno || '').trim();
  if (!/^\d{4}-\d{2}$/.test(target) || !/^\d{4}-\d{2}$/.test(current)) return false;
  return target >= current;
}

export function defaultContaFixaUntilMesAno(mesAno) {
  const { ano } = parseMesAno(mesAno);
  return `${ano + 1}-12`;
}

/**
 * Gera os meses em que um lançamento deve existir a partir do mês de criação.
 * - conta fixa: do mês informado até untilMesAno (default: dez do mesmo ano)
 * - parcelas: sequência contínua de parcela_atual até parcela_total (pode cruzar anos)
 * - demais: apenas o mês informado
 *
 * @param {string} mesAno
 * @param {{ contaFixa?: boolean, parcelaAtual?: number|null, parcelaTotal?: number|null, serieId?: string|null, untilMesAno?: string|null }} options
 */
export function buildReplicationSlotsFromStart(mesAno, options = {}) {
  const { contaFixa = false, parcelaAtual = null, parcelaTotal = null, serieId = null, untilMesAno = null } = options;
  const { ano, mes } = parseMesAno(mesAno);
  const startMesAno = `${ano}-${String(mes).padStart(2, '0')}`;

  if (contaFixa) {
    const endMesAno = (untilMesAno && /^\d{4}-\d{2}$/.test(String(untilMesAno)))
      ? String(untilMesAno)
      : `${ano}-12`;
    const startIdx = monthIndexFromMesAno(startMesAno);
    const endIdx = monthIndexFromMesAno(endMesAno);
    const slots = [];
    for (let idx = startIdx; idx <= endIdx; idx += 1) {
      slots.push({
        mes_ano: mesAnoFromMonthIndex(idx),
        conta_fixa: true,
        parcela_atual: null,
        parcela_total: null,
        serie_id: serieId || null,
      });
    }
    return slots;
  }

  const pa = Number(parcelaAtual);
  const pt = Number(parcelaTotal);
  if (Number.isFinite(pa) && Number.isFinite(pt) && pa >= 1 && pt >= pa) {
    const startIdx = monthIndexFromMesAno(startMesAno);
    const slots = [];
    for (let i = 0; pa + i <= pt; i += 1) {
      slots.push({
        mes_ano: mesAnoFromMonthIndex(startIdx + i),
        conta_fixa: false,
        parcela_atual: pa + i,
        parcela_total: pt,
        serie_id: serieId || null,
      });
    }
    return slots;
  }

  return [{
    mes_ano: startMesAno,
    conta_fixa: false,
    parcela_atual: null,
    parcela_total: null,
    serie_id: serieId || null,
  }];
}

/**
 * Agrupa lançamentos recorrentes do ano em séries (conta fixa ou parcelas).
 * @param {Array<Record<string, unknown>>} rows
 */
export function seriesDefinitionsFromYearRows(rows = []) {
  /** @type {Map<string, { type: 'conta_fixa'|'parcelas', descricao: string, valor: number, startMesAno: string, startCreatedAt?: string, parcelaAtual?: number, parcelaTotal?: number, serieId?: string|null }>} */
  const series = new Map();

  for (const row of rows) {
    const startMesAno = mesAnoFromRow(row);
    if (!startMesAno) continue;

    const descricao = String(row.descricao || '').trim();
    const descNorm = descricao.toLowerCase();
    if (!descNorm) continue;

    const valor = Number(row.valor || 0);
    const isContaFixa = row.conta_fixa === true || row.conta_fixa === 'true';
    const pt = Number(row.parcela_total);
    const pa = Number(row.parcela_atual);
    const serieId = row.serie_id ? String(row.serie_id) : null;

    if (isContaFixa) {
      const key = serieId ? `cf:${serieId}` : `cf:${descNorm}`;
      const existing = series.get(key);
      if (!existing || startMesAno < existing.startMesAno) {
        series.set(key, {
          type: 'conta_fixa',
          descricao,
          valor,
          startMesAno,
          startCreatedAt: String(row?.created_at || ''),
          serieId,
        });
      }
      continue;
    }

    if (Number.isFinite(pt) && Number.isFinite(pa) && pt >= 1 && pa >= 1) {
      const key = serieId ? `par:${serieId}` : `par:${descNorm}:${pt}`;
      const existing = series.get(key);
      if (
        !existing
        || pa < existing.parcelaAtual
        || (pa === existing.parcelaAtual && startMesAno < existing.startMesAno)
      ) {
        series.set(key, {
          type: 'parcelas',
          descricao,
          valor,
          startMesAno,
          startCreatedAt: String(row?.created_at || ''),
          parcelaAtual: pa,
          parcelaTotal: pt,
          serieId,
        });
      }
    }
  }

  return [...series.values()];
}

/** @param {ReturnType<typeof seriesDefinitionsFromYearRows>[number]} series */
export function slotsForSeries(series) {
  return buildReplicationSlotsFromStart(series.startMesAno, {
    contaFixa: series.type === 'conta_fixa',
    parcelaAtual: series.parcelaAtual ?? null,
    parcelaTotal: series.parcelaTotal ?? null,
    serieId: series.serieId ?? null,
  });
}

/** @param {ReturnType<typeof seriesDefinitionsFromYearRows>[number]} series @param {string} targetMesAno */
export function slotsNeededForMonth(series, targetMesAno) {
  return slotsForSeries(series).filter((slot) => slot.mes_ano === targetMesAno);
}

export function rowMatchesReplicationSlot(row, slot, descricao) {
  if (row?.serie_id && slot?.serie_id) {
    if (String(row.serie_id) !== String(slot.serie_id)) return false;
  } else {
    const descNorm = String(descricao || '').trim().toLowerCase();
    if (String(row?.descricao || '').trim().toLowerCase() !== descNorm) return false;
  }

  if (slot.conta_fixa) {
    return row?.conta_fixa === true || row?.conta_fixa === 'true';
  }

  if (slot.parcela_atual != null && slot.parcela_total != null) {
    return Number(row?.parcela_atual) === slot.parcela_atual
      && Number(row?.parcela_total) === slot.parcela_total;
  }

  return true;
}

export function createdAtForMesAno(mesAno, templateCreatedAt = null) {
  const { ano, mes } = parseMesAno(mesAno);
  const template = extractBrazilDateTimeParts(templateCreatedAt);
  if (template) {
    const maxDay = new Date(ano, mes, 0).getDate();
    const day = Math.min(template.day || 1, maxDay);
    return new Date(Date.UTC(
      ano,
      mes - 1,
      day,
      (template.hour || 0) + 3,
      template.minute || 0,
      template.second || 0,
      0,
    )).toISOString();
  }
  return new Date(ano, mes - 1, 1, 12, 0, 0, 0).toISOString();
}

export function buildInsertPayloadFromSlot(series, slot, status = 'pendente') {
  return {
    descricao: series.descricao,
    valor: series.valor,
    status,
    conta_fixa: slot.conta_fixa === true,
    parcela_atual: slot.parcela_atual,
    parcela_total: slot.parcela_total,
    serie_id: slot.serie_id || series.serieId || null,
    created_at: createdAtForMesAno(slot.mes_ano, series.startCreatedAt || null),
  };
}

function normalizeSerieDescricaoLocal(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function isParcelaRowLocal(row) {
  const atual = Number(row?.parcela_atual);
  const total = Number(row?.parcela_total);
  return Number.isInteger(atual) && Number.isInteger(total) && atual >= 1 && total >= 1 && atual <= total;
}

function isContaFixaRowLocal(row) {
  return (row?.conta_fixa === true || row?.conta_fixa === 'true') && !isParcelaRowLocal(row);
}

/** True se a série foi encerrada neste mês-alvo ou antes. */
export function serieEncerradaParaMes(row, targetMesAno) {
  const raw = String(row?.serie_encerrada_em || '').trim();
  if (!raw) return false;
  const encerradaMes = raw.length >= 7 ? raw.slice(0, 7) : '';
  return /^\d{4}-\d{2}$/.test(encerradaMes) && String(targetMesAno) >= encerradaMes;
}

function contaFixaAlreadyInMonthLocal(existingRows, template) {
  const rows = (existingRows || []).filter(isContaFixaRowLocal);
  if (!rows.length) return false;

  const serieId = template?.serie_id ? String(template.serie_id) : '';
  if (serieId && rows.some((row) => String(row.serie_id || '') === serieId)) return true;

  // Mesmo nome no mês = já existe (serie_id pode divergir entre meses legados).
  const descNorm = normalizeSerieDescricaoLocal(template?.descricao);
  if (!descNorm) return false;
  return rows.some((row) => normalizeSerieDescricaoLocal(row.descricao) === descNorm);
}

/**
 * Seleciona contas fixas do mês anterior que devem nascer no mês alvo.
 * Cruza ano; não recria série com serie_encerrada_em <= alvo.
 * Se o mês alvo já tem qualquer conta fixa com o mesmo nome (ou serie_id), não duplica.
 */
export function selectContaFixaCarryForward(prevRows = [], existingMonthRows = [], targetMesAno) {
  if (!/^\d{4}-\d{2}$/.test(String(targetMesAno || ''))) return [];
  const existingFixas = (existingMonthRows || []).filter(isContaFixaRowLocal);
  const toInsert = [];
  const seenKeys = new Set();

  for (const template of prevRows || []) {
    if (!isContaFixaRowLocal(template)) continue;
    if (serieEncerradaParaMes(template, targetMesAno)) continue;
    if (contaFixaAlreadyInMonthLocal(existingFixas, template)) continue;

    const serieId = template.serie_id ? String(template.serie_id) : '';
    const descKey = `desc:${normalizeSerieDescricaoLocal(template.descricao)}`;
    const key = serieId ? `serie:${serieId}` : descKey;
    if (!key || key === 'desc:' || seenKeys.has(key) || seenKeys.has(descKey)) continue;
    seenKeys.add(key);
    seenKeys.add(descKey);

    toInsert.push({
      descricao: String(template.descricao || '').trim(),
      valor: Number(template.valor || 0),
      status: 'pendente',
      pendente_mes: false,
      conta_fixa: true,
      parcela_atual: null,
      parcela_total: null,
      serie_id: serieId || null,
      serie_encerrada_em: null,
      created_at: createdAtForMesAno(targetMesAno, template.created_at || null),
    });
  }

  return toInsert;
}
