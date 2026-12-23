/** Financeiro, regras de domínio puras: séries, parcelas, períodos e mapeamento de erros. */
import { TABLE_DESPESAS_FIXAS, TABLE_FINANCAS, TABLE_POUPANCA_METAS, TABLE_POUPANCA, TIPO_REGISTRO_DESPESA_FIXA, TIPO_REGISTRO_GASTO_VARIADO, TIPO_REGISTRO_META_POUPANCA, TIPO_REGISTRO_POUPANCA, TIPO_REGISTRO_RECEITA, currentMesAnoBrazil, canReplicateContaFixaForMes, defaultContaFixaUntilMesAno, buildReplicationSlotsFromStart, createdAtForMesAno } from '../../features/financeiro/index.js';
import crypto from 'node:crypto';
import { replicationOptionsFromPayload } from './validation.js';

export function rowOrFirst(data) {
  if (Array.isArray(data)) return data[0] || null;
  return data || null;
}

export function isMissingTableError(error) {
  const code = String(error?.code || '');
  const message = String(error?.message || '').toLowerCase();
  return code === '42P01' || message.includes('does not exist') || message.includes('nao existe');
}

export function tableForTipoRegistro(tipoRegistro) {
  if (tipoRegistro === TIPO_REGISTRO_DESPESA_FIXA) return TABLE_DESPESAS_FIXAS;
  if (tipoRegistro === TIPO_REGISTRO_POUPANCA) return TABLE_POUPANCA;
  if (tipoRegistro === TIPO_REGISTRO_META_POUPANCA) return TABLE_POUPANCA_METAS;
  return TABLE_FINANCAS;
}

export function getContextUserId(context = {}) {
  return context?.userId ? String(context.userId) : '';
}

export function withContextUser(payload, context = {}) {
  const userId = getContextUserId(context);
  return userId ? { ...payload, user_id: userId } : payload;
}

export function withContextUserRows(rows, context = {}) {
  return (rows || []).map((row) => withContextUser(row, context));
}

export function resolveTipoRegistroFinanceiro(row, fallback = TIPO_REGISTRO_GASTO_VARIADO) {
  const tipo = String(row?.tipo || '').toLowerCase();
  if (tipo === 'receita') return TIPO_REGISTRO_RECEITA;
  return fallback;
}

export function buildDespesaFixaInsertPayloads(basePayload, mesAno, options = {}) {
  const contaFixa = basePayload.conta_fixa === true;
  const pendenteMes = basePayload.pendente_mes === true;
  const pt = Number(basePayload.parcela_total);
  const pa = Number(basePayload.parcela_atual);
  const hasParcelas = Number.isFinite(pt) && Number.isFinite(pa) && pt >= 1 && pa >= 1;
  const replicarFuturo = options.replicarFuturo === true;

  const serieId = basePayload.serie_id || ((contaFixa || hasParcelas) ? crypto.randomUUID() : null);

  let slots;
  if (contaFixa && !hasParcelas) {
    // Conta fixa: só o mês atual, salvo replicação opt-in confirmada no cliente.
    const minMesAno = options.currentMesAno || currentMesAnoBrazil(options.now);
    if (replicarFuturo && canReplicateContaFixaForMes(mesAno, minMesAno)) {
      const untilMesAno = options.untilMesAno || defaultContaFixaUntilMesAno(mesAno);
      slots = buildReplicationSlotsFromStart(mesAno, {
        contaFixa: true,
        serieId,
        untilMesAno,
      });
    } else {
      slots = [{
        mes_ano: mesAno,
        conta_fixa: true,
        parcela_atual: null,
        parcela_total: null,
        serie_id: serieId,
      }];
    }
  } else {
    slots = buildReplicationSlotsFromStart(mesAno, {
      ...replicationOptionsFromPayload(basePayload),
      serieId,
    });
  }

  return slots.map((slot) => ({
    descricao: basePayload.descricao,
    valor: basePayload.valor,
    status: pendenteMes && slot.mes_ano === mesAno ? 'pendente' : (basePayload.status || 'pendente'),
    pendente_mes: pendenteMes && slot.mes_ano === mesAno,
    conta_fixa: slot.conta_fixa === true,
    parcela_atual: slot.parcela_atual,
    parcela_total: slot.parcela_total,
    serie_id: slot.serie_id || serieId || null,
    created_at: createdAtForMesAno(slot.mes_ano, basePayload.created_at || null),
  }));
}

export function normalizeSerieDescricao(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function mesAnoFromDateLike(dateLike) {
  const match = String(dateLike || '').match(/^(\d{4})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}` : '';
}

export function isParcelaRow(row) {
  const atual = Number(row?.parcela_atual);
  const total = Number(row?.parcela_total);
  return Number.isInteger(atual) && Number.isInteger(total) && atual >= 1 && total >= 1 && atual <= total;
}

export function addMonthsToMesAno(mesAno, offset) {
  if (!/^\d{4}-\d{2}$/.test(String(mesAno || ''))) return '';
  const [ano, mes] = String(mesAno).split('-').map(Number);
  const date = new Date(Date.UTC(ano, mes - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function buildFutureParcelaSlotsFromRow(row) {
  if (!isParcelaRow(row)) return [];
  const currentMesAno = mesAnoFromDateLike(row.created_at);
  if (!currentMesAno) return [];
  const atual = Number(row.parcela_atual);
  const total = Number(row.parcela_total);
  const startMesAno = addMonthsToMesAno(currentMesAno, -(atual - 1));
  if (!startMesAno) return [];
  return buildReplicationSlotsFromStart(startMesAno, {
    parcelaAtual: 1,
    parcelaTotal: total,
    serieId: row.serie_id || null,
  }).filter((slot) => Number(slot.parcela_atual) > atual);
}

export function firstDayOfMesAno(mesAno) {
  if (!/^\d{4}-\d{2}$/.test(String(mesAno || ''))) return null;
  return `${mesAno}-01`;
}

export function rangeDiasMes(ano, mes) {
  const lastDay = new Date(ano, mes, 0).getDate();
  const mm = String(mes).padStart(2, '0');
  return {
    dayStart: `${ano}-${mm}-01`,
    dayEnd: `${ano}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function periodOrFilter({ dayStart, dayEnd, start, end }) {
  return `and(data_lancamento.gte.${dayStart},data_lancamento.lte.${dayEnd}),and(created_at.gte.${start},created_at.lte.${end})`;
}

export function paginatedRows(rows, page, limit) {
  const source = Array.isArray(rows) ? rows : [];
  return {
    rows: source.slice(0, limit),
    pagination: { page, limit, has_more: source.length > limit },
  };
}

export function isContaFixaRow(row) {
  return (row?.conta_fixa === true || row?.conta_fixa === 'true') && !isParcelaRow(row);
}

export function financeiroAtomicError(error) {
  if (error.code === 'P0002') return { status: 404, data: { error: 'Registro de origem nao encontrado.' } };
  if (error.code === '42501') return { status: 403, data: { error: 'Acesso nao autorizado.' } };
  if (['42883','PGRST202'].includes(error.code)) return { status: 503, data: { error: 'Atualize a migration de operacoes financeiras atomicas.' } };
  if (error.code === '22023') return { status: 400, data: { error: 'Operacao financeira invalida.' } };
  return { status: 500, data: { error: 'Nao foi possivel concluir a operacao financeira. Nenhuma alteracao foi confirmada.' } };
}

export const PENDENTE_MES_ANTERIOR_COLUMN = 'pendente_mes_anterior';

/**
 * Guarda a pendência do mês ao marcar uma fixa como paga e a devolve ao desmarcar.
 * Usa a coluna `pendente_mes_anterior` só quando ela veio na linha atual (select *);
 * sem a migration aplicada, devolve o payload sem mudança.
 */
export function applyPendenciaMesMemory(payload, existingRow, body = {}) {
  if (!payload || !existingRow || !(PENDENTE_MES_ANTERIOR_COLUMN in existingRow)) return payload;
  const out = { ...payload };
  if (body.pendente_mes !== undefined) {
    out[PENDENTE_MES_ANTERIOR_COLUMN] = null;
    return out;
  }
  if (out.status === undefined) return out;
  const wasPago = String(existingRow.status || '').toLowerCase() === 'pago';
  if (out.status === 'pago' && !wasPago) {
    out[PENDENTE_MES_ANTERIOR_COLUMN] = existingRow.pendente_mes === true || existingRow.pendente_mes === 'true';
  } else if (out.status === 'pendente' && wasPago) {
    const anterior = existingRow[PENDENTE_MES_ANTERIOR_COLUMN];
    out.pendente_mes = anterior === true || anterior === 'true';
    out[PENDENTE_MES_ANTERIOR_COLUMN] = null;
  }
  return out;
}
