/**
 * Financeiro, camada de serviço: orquestra validação, domínio e repositório.
 * Acesso a dados só via financeiroRepository(context), que aplica o filtro de user_id.
 */
import { financeiroRepository } from './repository.js';
import { TABLE_DESPESAS_FIXAS, TABLE_FINANCAS, TABLE_POUPANCA_METAS, TABLE_POUPANCA, TIPO_REGISTRO_DESPESA_FIXA, TIPO_REGISTRO_GASTO_VARIADO, TIPO_REGISTRO_META_POUPANCA, TIPO_REGISTRO_POUPANCA, TIPO_REGISTRO_RECEITA, parseMesAno, rangeMes, filtrarFinancasPorMes, classificarFinancas, montarTabelaFinanceiroRows, payloadInsertFinanceiro, payloadResgatePoupanca, payloadEditarPoupanca, payloadUpdateFinanceiro, inferTipoRegistro, currentMesAnoBrazil, canReplicateContaFixaForMes, defaultContaFixaUntilMesAno, buildReplicationSlotsFromStart, seriesDefinitionsFromYearRows, slotsNeededForMonth, rowMatchesReplicationSlot, buildInsertPayloadFromSlot, createdAtForMesAno, serieEncerradaParaMes, selectContaFixaCarryForward } from '../../features/financeiro/index.js';
import crypto from 'node:crypto';
import { rowOrFirst, isMissingTableError, tableForTipoRegistro, getContextUserId, withContextUser, withContextUserRows, resolveTipoRegistroFinanceiro, buildDespesaFixaInsertPayloads, normalizeSerieDescricao, mesAnoFromDateLike, isParcelaRow, addMonthsToMesAno, buildFutureParcelaSlotsFromRow, firstDayOfMesAno, rangeDiasMes, periodOrFilter, paginatedRows, isContaFixaRow, financeiroAtomicError, applyPendenciaMesMemory } from './domain.js';
import { isOfflineDev, buildFinanceiroMockResponse } from './mock.js';
import { normalizeDate, parseReplicarFuturoFlag, normalizeFinanceiroSection, parseFinanceiroPage } from './validation.js';
import { DESPESA_FIXA_SERIES_COLUMNS, FINANCAS_LIST_COLUMNS, FIXAS_LIST_COLUMNS, POUPANCA_LIST_COLUMNS } from './columns.js';

/**
 * Atualiza nome/valor do mês atual e dos meses seguintes (nunca o passado).
 * Insere meses faltantes da série até untilMesAno.
 */
function resolveCurrentMesAno(context = {}) {
  if (context?.currentMesAno && /^\d{4}-\d{2}$/.test(String(context.currentMesAno))) {
    return String(context.currentMesAno);
  }
  return currentMesAnoBrazil(context?.now);
}

export async function replicateContaFixaForward(existingRow, { descricao, valor, mesAno, untilMesAno, previousDescricao }, context = {}) {
  if (!existingRow?.id) return existingRow;
  const minMesAno = resolveCurrentMesAno(context);
  if (!canReplicateContaFixaForMes(mesAno, minMesAno)) {
    throw new Error(`Replicacao de conta fixa so e permitida a partir do mes atual (${minMesAno})`);
  }

  const hadSerieId = Boolean(existingRow.serie_id);
  const serieId = existingRow.serie_id || crypto.randomUUID();
  const desc = descricao !== undefined ? String(descricao).trim() : String(existingRow.descricao || '').trim();
  const val = valor !== undefined ? Number(valor) : Number(existingRow.valor || 0);
  const endMesAno = untilMesAno || defaultContaFixaUntilMesAno(mesAno);
  const slots = buildReplicationSlotsFromStart(mesAno, {
    contaFixa: true,
    serieId,
    untilMesAno: endMesAno,
  });

  const { ano: startAno, mes: startMes } = parseMesAno(mesAno);
  const { start: rangeStart } = rangeMes(startAno, startMes);
  const { ano: endAno, mes: endMes } = parseMesAno(endMesAno);
  const { end: rangeEnd } = rangeMes(endAno, endMes);

  let existingSeriesRows = [];
  if (hadSerieId) {
    const { data, error: listErr } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
        .select('id, created_at, serie_id, conta_fixa')
        .eq('serie_id', serieId)
        .eq('conta_fixa', true)
        .gte('created_at', rangeStart)
        .lte('created_at', rangeEnd);
    if (listErr) throw listErr;
    existingSeriesRows = data || [];
  } else {
    const prevNorm = normalizeSerieDescricao(previousDescricao !== undefined ? previousDescricao : existingRow.descricao);
    if (prevNorm) {
      const { data, error: listErr } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
          .select('id, descricao, created_at, serie_id, conta_fixa')
          .eq('conta_fixa', true)
          .gte('created_at', rangeStart)
          .lte('created_at', rangeEnd);
      if (listErr) throw listErr;
      existingSeriesRows = (data || []).filter(
        (candidate) => !candidate.serie_id && normalizeSerieDescricao(candidate.descricao) === prevNorm
      );
    }
  }

  const byMes = new Map();
  for (const row of existingSeriesRows || []) {
    const key = mesAnoFromDateLike(row.created_at);
    if (key) byMes.set(key, row);
  }

  // Garante serie_id + campos no registro editado (mês atual).
  const { error: curErr } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
      .update({ descricao: desc, valor: val, conta_fixa: true, serie_id: serieId })
      .eq('id', existingRow.id);
  if (curErr) throw curErr;
  byMes.set(mesAno, { id: existingRow.id, created_at: existingRow.created_at, serie_id: serieId });

  const toInsert = [];
  for (const slot of slots) {
    const found = byMes.get(slot.mes_ano);
    if (found?.id) {
      if (String(found.id) === String(existingRow.id)) continue;
      const { error: updErr } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
          .update({ descricao: desc, valor: val, conta_fixa: true, serie_id: serieId })
          .eq('id', found.id);
      if (updErr) throw updErr;
      continue;
    }
    toInsert.push({
      descricao: desc,
      valor: val,
      status: 'pendente',
      pendente_mes: false,
      conta_fixa: true,
      parcela_atual: null,
      parcela_total: null,
      serie_id: serieId,
      created_at: createdAtForMesAno(slot.mes_ano, existingRow.created_at || null),
    });
  }

  if (toInsert.length) {
    const { error: insErr } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
      .insert(withContextUserRows(toInsert, context));
    if (insErr) throw insErr;
  }

  return { ...existingRow, descricao: desc, valor: val, serie_id: serieId, conta_fixa: true };
}

export async function findFutureParcelaIds(row, context = {}) {
  if (!isParcelaRow(row)) return [];
  const futureSlots = buildFutureParcelaSlotsFromRow(row);
  if (!futureSlots.length) return [];

  if (row.serie_id) {
    const { data, error } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
      .select('id, parcela_atual')
      .eq('serie_id', row.serie_id)
      .gt('parcela_atual', row.parcela_atual);
    if (error) throw error;
    return (data || []).map((r) => r.id).filter(Boolean);
  }

  const { data, error } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
    .select('id, descricao, parcela_atual, parcela_total, created_at')
    .eq('parcela_total', row.parcela_total);

  if (error) throw error;

  const descricaoSerie = normalizeSerieDescricao(row.descricao);
  const futureSlotKeys = new Set(futureSlots.map((slot) => `${slot.mes_ano}:${slot.parcela_atual}`));

  return (data || [])
    .filter((candidate) => normalizeSerieDescricao(candidate?.descricao) === descricaoSerie)
    .filter((candidate) => Number(candidate?.parcela_total) === Number(row.parcela_total))
    .filter((candidate) => futureSlotKeys.has(`${mesAnoFromDateLike(candidate?.created_at)}:${Number(candidate?.parcela_atual)}`))
    .map((candidate) => candidate.id)
    .filter(Boolean);
}

export async function cleanupFutureParcelas(row, context = {}) {
  const ids = await findFutureParcelaIds(row, context);
  if (!ids.length) return;
  const { error } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS).delete().in('id', ids);
  if (error) throw error;
}

/** Propaga nome/valor para as parcelas seguintes da série (não altera parcelas já passadas). */
export async function propagateParcelaFieldsForward(row, { descricao, valor }, context = {}) {
  if (!isParcelaRow(row)) return;
  const atual = Number(row.parcela_atual);
  const total = Number(row.parcela_total);
  const fields = {};
  if (descricao !== undefined) fields.descricao = String(descricao).trim();
  if (valor !== undefined) fields.valor = Number(valor);
  if (!Object.keys(fields).length) return;

  if (row.serie_id) {
    const { error } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
        .update(fields)
        .eq('serie_id', row.serie_id)
        .gt('parcela_atual', atual)
        .lte('parcela_atual', total);
    if (error) throw error;
    return;
  }

  const ids = await findFutureParcelaIds(row, context);
  if (!ids.length) return;
  const { error } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS).update(fields).in('id', ids);
  if (error) throw error;
}

/**
 * Marca a série de conta fixa como encerrada a partir do mês do lançamento.
 * Impede rematerialização automática nos meses >= esse mês.
 */
export async function markSerieContaFixaEncerrada(row, context = {}) {
  if (row?.conta_fixa !== true && row?.conta_fixa !== 'true') return;
  const rowMesAno = mesAnoFromDateLike(row.created_at);
  const encerradaEm = firstDayOfMesAno(rowMesAno);
  if (!encerradaEm) return;

  if (row.serie_id) {
    const { error } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
        .update({ serie_encerrada_em: encerradaEm })
        .eq('serie_id', row.serie_id)
        .eq('conta_fixa', true);
    if (error) throw error;
    return;
  }

  const descricaoNorm = normalizeSerieDescricao(row.descricao);
  if (!descricaoNorm) return;

  const { data, error } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
      .select('id, descricao, conta_fixa')
      .eq('conta_fixa', true);
  if (error) throw error;

  const ids = (data || [])
    .filter((r) => normalizeSerieDescricao(r.descricao) === descricaoNorm)
    .map((r) => r.id)
    .filter(Boolean);
  if (!ids.length) return;

  const { error: updErr } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
      .update({ serie_encerrada_em: encerradaEm })
      .in('id', ids);
  if (updErr) throw updErr;
}

export async function cleanupFutureContaFixa(row, context = {}) {
  if (row?.conta_fixa !== true && row?.conta_fixa !== 'true') return;
  const rowMesAno = mesAnoFromDateLike(row.created_at);
  if (!rowMesAno) return;
  const [ano, mes] = rowMesAno.split('-').map(Number);
  const futuroCutoff = new Date(Date.UTC(ano, mes - 1, 1)).toISOString();

  await markSerieContaFixaEncerrada(row, context);

  if (row.serie_id) {
    const { data, error } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
        .select('id, created_at')
        .eq('serie_id', row.serie_id)
        .gte('created_at', futuroCutoff);
    if (error) throw error;
    const ids = (data || [])
      .filter((r) => String(r.id) !== String(row.id))
      .map((r) => r.id)
      .filter(Boolean);
    if (!ids.length) return;
    const { error: delErr } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS).delete().in('id', ids);
    if (delErr) throw delErr;
    return;
  }

  const descricaoNorm = normalizeSerieDescricao(row.descricao);
  if (!descricaoNorm) return;

  const { data, error } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
      .select('id, descricao, conta_fixa, created_at')
      .eq('conta_fixa', true)
      .gte('created_at', futuroCutoff);
  if (error) throw error;

  const ids = (data || [])
    .filter((r) => String(r.id) !== String(row.id))
    .filter((r) => normalizeSerieDescricao(r.descricao) === descricaoNorm)
    .map((r) => r.id)
    .filter(Boolean);

  if (!ids.length) return;
  const { error: delErr } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS).delete().in('id', ids);
  if (delErr) throw delErr;
}

/**
 * Continua contas fixas ativas do mês anterior para o mês alvo (cruza ano).
 * Respeita serie_encerrada_em para não ressuscitar série apagada.
 */
export async function materializeContasFixasFromPreviousMonth(mesAno, existingMonthRows, context = {}) {
  const prevMesAno = addMonthsToMesAno(mesAno, -1);
  if (!prevMesAno) return [];

  const { ano: prevAno, mes: prevMes } = parseMesAno(prevMesAno);
  const { start: prevStart, end: prevEnd } = rangeMes(prevAno, prevMes);

  const { data: prevRows, error: prevErr } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
      .select(DESPESA_FIXA_SERIES_COLUMNS)
      .eq('conta_fixa', true)
      .gte('created_at', prevStart)
      .lte('created_at', prevEnd);
  if (prevErr || !prevRows?.length) return [];

  // Alinha serie_id do mês alvo ao do mês anterior quando o nome já existe (legado divergente).
  await healContaFixaSerieIdsFromPrevious(prevRows, existingMonthRows, mesAno, context);

  return selectContaFixaCarryForward(prevRows, existingMonthRows, mesAno);
}

/**
 * Se o mês alvo já tem a conta pelo nome, mas com outro serie_id, herda o do mês anterior.
 * Mantém a série contínua a partir da referência (ex.: dezembro → 2027+).
 */
export async function healContaFixaSerieIdsFromPrevious(prevRows, existingMonthRows, targetMesAno, context = {}) {
  const existing = (existingMonthRows || []).filter(isContaFixaRow);
  if (!existing.length) return;

  const prevByDesc = new Map();
  for (const row of prevRows || []) {
    if (!isContaFixaRow(row)) continue;
    if (serieEncerradaParaMes(row, targetMesAno)) continue;
    const desc = normalizeSerieDescricao(row.descricao);
    const serieId = row.serie_id ? String(row.serie_id) : '';
    if (!desc || !serieId) continue;
    if (!prevByDesc.has(desc)) prevByDesc.set(desc, serieId);
  }

  for (const row of existing) {
    if (!row?.id) continue;
    const desc = normalizeSerieDescricao(row.descricao);
    const expected = prevByDesc.get(desc);
    if (!expected) continue;
    if (String(row.serie_id || '') === expected) continue;
    const { error } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
        .update({ serie_id: expected })
        .eq('id', row.id);
    if (error) throw error;
    row.serie_id = expected;
  }
}

export async function materializeDespesasFixasMes(mesAno, context = {}) {
  if (!mesAno || !/^\d{4}-\d{2}$/.test(mesAno)) return { criados: 0 };
  const { ano, mes } = parseMesAno(mesAno);
  const yearStart = new Date(ano, 0, 1).toISOString();
  const yearEnd = new Date(ano, 11, 31, 23, 59, 59, 999).toISOString();

  const { start, end } = rangeMes(ano, mes);
  const { data: monthRows, error: monthErr } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
    .select(DESPESA_FIXA_SERIES_COLUMNS)
    .gte('created_at', start)
    .lte('created_at', end);

  if (monthErr) return { criados: 0 };
  const existing = monthRows || [];
  const toInsert = [];

  // Contas fixas: herdam do mês anterior (inclui virada de ano).
  // Match por nome/serie_id evita duplicar quando o mês já tem lançamentos (serie_id legado divergente).
  const fromPrev = await materializeContasFixasFromPreviousMonth(mesAno, existing, context);
  toInsert.push(...fromPrev);

  // Parcelas: materializa a partir das séries do ano-alvo (comportamento anterior).
  const { data: yearRows, error: yearErr } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
    .select(DESPESA_FIXA_SERIES_COLUMNS)
    .gte('created_at', yearStart)
    .lte('created_at', yearEnd);

  if (!yearErr && yearRows?.length) {
    const series = seriesDefinitionsFromYearRows(yearRows);
    for (const item of series) {
      if (item.type === 'conta_fixa') continue;

      const alreadyInitializedInYear = yearRows.some((row) => rowMatchesReplicationSlot(row, { conta_fixa: false, parcela_atual: item.parcelaAtual, parcela_total: item.parcelaTotal, serie_id: item.serieId }, item.descricao));
      if (alreadyInitializedInYear) continue;

      const needed = slotsNeededForMonth(item, mesAno);
      for (const slot of needed) {
        const alreadyExists = existing.some((row) => rowMatchesReplicationSlot(row, slot, item.descricao));
        if (alreadyExists) continue;
        toInsert.push(buildInsertPayloadFromSlot(item, slot));
      }
    }
  }

  if (!toInsert.length) return { criados: 0 };
  const { error: insertErr } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS).insert(withContextUserRows(toInsert, context));
  if (insertErr) throw insertErr;
  return { criados: toInsert.length };
}

export async function garantirDespesasFixasMes(mesAno, context = {}) {
  return materializeDespesasFixasMes(mesAno, context);
}

export async function obterFinanceiroSecao(query = {}, context = {}) {
  const section = normalizeFinanceiroSection(query.secao);
  const { ano, mes } = parseMesAno(query.mes_ano);
  const { start, end, mes_ano } = rangeMes(ano, mes);
  const { dayStart, dayEnd } = rangeDiasMes(ano, mes);
  const monthPeriodFilter = periodOrFilter({ dayStart, dayEnd, start, end });
  const base = { mes_ano, secao: section };

  if (section === 'data') {
    const [financasResult, fixasResult] = await Promise.all([
      financeiroRepository(context).from(TABLE_FINANCAS).select(FINANCAS_LIST_COLUMNS).or(monthPeriodFilter).order('created_at', { ascending: false }),
      financeiroRepository(context).from(TABLE_DESPESAS_FIXAS).select(FIXAS_LIST_COLUMNS).gte('created_at', start).lte('created_at', end).order('created_at', { ascending: false }),
    ]);
    if (financasResult.error) return { error: financasResult.error.message, status: 500 };
    if (fixasResult.error) return { error: fixasResult.error.message, status: 500 };

    const financasMes = filtrarFinancasPorMes(financasResult.data || [], ano, mes);
    const { receitas, gastosVariados } = classificarFinancas(financasMes);
    const fixas = fixasResult.data || [];
    const receitasTotal = receitas.reduce((sum, row) => sum + Number(row.valor || 0), 0);
    const variadasTotal = gastosVariados.reduce((sum, row) => sum + Number(row.valor || 0), 0);
    const fixasTotal = fixas.reduce((sum, row) => sum + Number(row.valor || 0), 0);
    const despesasTotais = fixasTotal + variadasTotal;

    return {
      status: 200,
      data: {
        ...base,
        dashboard: {
          receitas: receitasTotal,
          despesas_fixas: fixasTotal,
          despesas_variadas: variadasTotal,
          despesas_totais: despesasTotais,
          saldo: receitasTotal - despesasTotais,
          liquido: receitasTotal - despesasTotais,
        },
        tabelas: {
          despesas_fixas: montarTabelaFinanceiroRows(fixas, TIPO_REGISTRO_DESPESA_FIXA),
          gastos_variados: montarTabelaFinanceiroRows(gastosVariados, TIPO_REGISTRO_GASTO_VARIADO)
            .map((row) => ({ ...row, tipo_registro: resolveTipoRegistroFinanceiro(row, TIPO_REGISTRO_GASTO_VARIADO) })),
          receitas: montarTabelaFinanceiroRows(receitas, TIPO_REGISTRO_RECEITA),
        },
      },
    };
  }

  const { page, limit, from, to } = parseFinanceiroPage(query);
  if (section === 'poupanca') {
    const [resumoResult, logsResult] = await Promise.all([
      financeiroRepository(context).from('vw_financeiro_poupanca_resumo').select('total_acumulado,meta_id,nome_meta,valor_meta,data_inicio,progresso,status_meta'),
      financeiroRepository(context).from(TABLE_POUPANCA).select(POUPANCA_LIST_COLUMNS).order('created_at', { ascending: false }).range(from, to),
    ]);
    if (logsResult.error && !isMissingTableError(logsResult.error)) return { error: logsResult.error.message, status: 500 };
    const pageData = paginatedRows(logsResult.data, page, limit);
    const resumo = resumoResult.data?.[0] || {};
    const metaAtiva = resumo.meta_id ? {
      id: resumo.meta_id,
      nome_meta: String(resumo.nome_meta || ''),
      valor_meta: Number(resumo.valor_meta || 0),
      data_inicio: normalizeDate(resumo.data_inicio),
      progresso: Number(resumo.progresso || 0),
      status: resumo.status_meta || 'sem_meta',
    } : null;
    return {
      status: 200,
      data: {
        ...base,
        poupanca: {
          configurada: !logsResult.error,
          meta_configurada: !resumoResult.error,
          total: Number(resumo.total_acumulado || 0),
          logs: montarTabelaFinanceiroRows(pageData.rows, TIPO_REGISTRO_POUPANCA),
          meta_ativa: metaAtiva,
          pagination: pageData.pagination,
        },
      },
    };
  }

  return { status: 400, data: { error: 'secao invalida' } };
}

export async function obterFinanceiroMes(query = {}, context = {}) {
  if (isOfflineDev()) {
    return buildFinanceiroMockResponse(query, context);
  }

  if (normalizeFinanceiroSection(query.secao)) {
    return obterFinanceiroSecao(query, context);
  }

  const { ano, mes } = parseMesAno(query.mes_ano);
  const { start, end, mes_ano } = rangeMes(ano, mes);
  const { dayStart, dayEnd } = rangeDiasMes(ano, mes);
  const monthPeriodFilter = periodOrFilter({ dayStart, dayEnd, start, end });

  const [
    resumoMensalResult,
    poupancaResumoResult,
    financasMesResult,
    despesasFixasMesResult,
    poupancaLogsResult,
  ] = await Promise.all([
    // ── Views: o banco agrega e entrega pronto ─────────────────────────────
    financeiroRepository(context).from('vw_financeiro_resumo_mensal')
        .select('receitas,despesas_variadas,despesas_fixas,saldo,fixas_pagas,fixas_pendentes')
        .eq('mes_ano', mes_ano),
    financeiroRepository(context).from('vw_financeiro_poupanca_resumo')
        .select('total_acumulado,meta_id,nome_meta,valor_meta,data_inicio,progresso,status_meta'),
    // ── Raw: apenas linhas do mês para tabelas de exibição e análise textual ─
    financeiroRepository(context).from(TABLE_FINANCAS)
        .select('*')
        .or(monthPeriodFilter)
        .order('created_at', { ascending: false }),
    financeiroRepository(context).from(TABLE_DESPESAS_FIXAS)
        .select('*')
        .gte('created_at', start)
        .lte('created_at', end)
        .order('created_at', { ascending: false }),
    financeiroRepository(context).from(TABLE_POUPANCA)
        .select('*')
        .order('created_at', { ascending: false }),
  ]);

  if (financasMesResult.error) return { error: financasMesResult.error.message, status: 500 };
  if (despesasFixasMesResult.error) return { error: despesasFixasMesResult.error.message, status: 500 };

  let poupancaConfigured = true;
  if (poupancaLogsResult.error) {
    if (isMissingTableError(poupancaLogsResult.error)) poupancaConfigured = false;
    else return { error: poupancaLogsResult.error.message, status: 500 };
  }

  let poupancaMetaConfigured = true;
  if (poupancaResumoResult.error && !isMissingTableError(poupancaResumoResult.error)) {
    poupancaMetaConfigured = false;
  }

  // ── Dashboard (banco agregou, Node só lê) ─────────────────────────────────
  const resumoRow = resumoMensalResult.data?.[0] || {};
  const despesas_variadas_val = Number(resumoRow.despesas_variadas || 0);
  const despesas_fixas_val = Number(resumoRow.despesas_fixas || 0);
  const despesas_totais_val = Math.round((despesas_variadas_val + despesas_fixas_val) * 100) / 100;
  const saldo_val = Number(resumoRow.saldo || 0);
  const dashboard = {
    receitas: Number(resumoRow.receitas || 0),
    despesas_fixas: despesas_fixas_val,
    despesas_variadas: despesas_variadas_val,
    despesas_totais: despesas_totais_val,
    saldo: saldo_val,
    liquido: saldo_val,
  };

  // ── Poupança (banco calculou total, progresso e status) ───────────────────
  const poupancaResumoRow = poupancaResumoResult.data?.[0] || {};
  const poupancaTotal = Number(poupancaResumoRow.total_acumulado || 0);
  const valorMeta = Number(poupancaResumoRow.valor_meta || 0);
  const progressoMeta = Number(poupancaResumoRow.progresso || 0);
  const statusMeta = poupancaResumoRow.status_meta || 'sem_meta';
  const poupancaMetaAtiva = poupancaResumoRow.meta_id
    ? {
        id: poupancaResumoRow.meta_id,
        nome_meta: String(poupancaResumoRow.nome_meta || ''),
        valor_meta: valorMeta,
        data_inicio: normalizeDate(poupancaResumoRow.data_inicio),
        progresso: Math.round(progressoMeta * 10000) / 10000,
        status: statusMeta,
      }
    : null;

  // ── Tabelas de exibição (rows individuais para o frontend) ────────────────
  const financasMes = filtrarFinancasPorMes(financasMesResult.data || [], ano, mes);
  const { receitas: receitasRaw, gastosVariados } = classificarFinancas(financasMes);
  const despesasFixasRowsRaw = despesasFixasMesResult.data || [];
  const poupancaRowsRaw = poupancaLogsResult.data || [];

  const receitasTabela = montarTabelaFinanceiroRows(receitasRaw, TIPO_REGISTRO_RECEITA);
  const gastosVariadosTabela = montarTabelaFinanceiroRows(gastosVariados, TIPO_REGISTRO_GASTO_VARIADO)
    .map((r) => ({ ...r, tipo_registro: resolveTipoRegistroFinanceiro(r, TIPO_REGISTRO_GASTO_VARIADO) }));
  const despesasFixasTabela = montarTabelaFinanceiroRows(despesasFixasRowsRaw, TIPO_REGISTRO_DESPESA_FIXA);
  const poupancaTabela = montarTabelaFinanceiroRows(poupancaRowsRaw, TIPO_REGISTRO_POUPANCA);

  return {
    status: 200,
    data: {
      mes_ano,
      dashboard,
      tabelas: {
        despesas_fixas: despesasFixasTabela,
        gastos_variados: gastosVariadosTabela,
        receitas: receitasTabela,
        poupanca: poupancaTabela,
      },
      poupanca: {
        configurada: poupancaConfigured,
        meta_configurada: poupancaMetaConfigured,
        total: poupancaTotal,
        logs: poupancaTabela,
        meta_ativa: poupancaMetaAtiva,
      },
    },
  };
}

export async function criarRegistro(body = {}, context = {}) {
  if (String(body.tipo_registro || '').trim() === 'resgate_poupanca') {
    const parsedResgate = payloadResgatePoupanca(body);
    if (parsedResgate.error) return { status: 400, data: { error: parsedResgate.error } };
    const userId = getContextUserId(context);
    if (!userId) return { status: 401, data: { error: 'usuario obrigatorio para resgate' } };

    const { data, error } = await financeiroRepository(context).rpc('resgatar_poupanca', {
      p_user_id: userId,
      p_valor: parsedResgate.valor,
      p_motivo: parsedResgate.motivo_resgate,
      p_data_lancamento: parsedResgate.data_lancamento,
    });
    if (error) {
      const message = String(error.message || 'Falha ao realizar resgate');
      const status = /saldo insuficiente|valor do resgate|motivo/i.test(message) ? 400 : 500;
      return { status, data: { error: message } };
    }
    const row = rowOrFirst(data);
    return { status: 201, data: { ...(row || {}), tipo_registro: 'resgate_poupanca' } };
  }
  const parsed = payloadInsertFinanceiro(body);
  if (parsed.error) return { status: 400, data: { error: parsed.error } };
  const table = tableForTipoRegistro(parsed.tipo_registro);
  const payload = withContextUser(parsed.payload, context);

  if (parsed.tipo_registro === TIPO_REGISTRO_DESPESA_FIXA && body.mes_ano && /^\d{4}-\d{2}$/.test(String(body.mes_ano))) {
    const mesAno = String(body.mes_ano);
    const minMesAno = resolveCurrentMesAno(context);
    const replicarFuturo = parseReplicarFuturoFlag(body)
      && payload.conta_fixa === true
      && canReplicateContaFixaForMes(mesAno, minMesAno);
    const insertPayloads = withContextUserRows(
      buildDespesaFixaInsertPayloads(payload, mesAno, {
        replicarFuturo,
        currentMesAno: minMesAno,
        untilMesAno: replicarFuturo ? defaultContaFixaUntilMesAno(mesAno) : null,
      }),
      context
    );
    const { data, error } = await financeiroRepository(context).from(table)
      .insert(insertPayloads)
      .select();
    if (error) return { status: 500, data: { error: error.message } };
    const rows = Array.isArray(data) ? data : (data ? [data] : []);
    const row = rows.find((item) => String(item?.created_at || '').slice(0, 7) === mesAno) || rows[0] || null;
    return {
      status: 201,
      data: {
        ...(row || {}),
        tipo_registro: parsed.tipo_registro,
        replicado_futuro: replicarFuturo,
        meses_criados: rows.length,
      },
    };
  }

  if (parsed.tipo_registro === TIPO_REGISTRO_META_POUPANCA) {
    const { data, error } = await financeiroRepository(context).rpc('financeiro_criar_meta', {
      p_user_id: getContextUserId(context), p_payload: parsed.payload,
    });
    if (error) return financeiroAtomicError(error);
    return { status: 201, data: { ...rowOrFirst(data), tipo_registro: parsed.tipo_registro } };
  }

  const { data, error } = await financeiroRepository(context).from(table).insert(payload).select().single();
  if (error) return { status: 500, data: { error: error.message } };
  const row = rowOrFirst(data);
  return { status: 201, data: { ...(row || {}), tipo_registro: parsed.tipo_registro } };
}

/**
 * Edita valor e descrição (depósito) ou motivo (retirada) de um lançamento da poupança do próprio usuário.
 * O total acumulado vem da view (soma dos lançamentos), então recalcula sozinho; aqui só se garante
 * que a edição não deixa a poupança negativa, a mesma regra do resgate.
 */
export async function editarLancamentoPoupanca(body = {}, context = {}) {
  const id = String(body.id ?? '').trim();
  if (!id) return { status: 400, data: { error: 'id obrigatorio' } };
  const { data: found, error: findErr } = await financeiroRepository(context).from(TABLE_POUPANCA)
    .select('id,valor,descricao,motivo_resgate').eq('id', id).limit(1);
  if (findErr) return { status: 500, data: { error: findErr.message } };
  const existing = Array.isArray(found) ? found[0] : found;
  if (!existing) return { status: 404, data: { error: 'lancamento da poupanca nao encontrado' } };

  const parsed = payloadEditarPoupanca({ ...body, id }, existing);
  if (parsed.error) return { status: 400, data: { error: parsed.error } };

  const { data: todos, error: totalErr } = await financeiroRepository(context).from(TABLE_POUPANCA).select('id,valor');
  if (totalErr) return { status: 500, data: { error: totalErr.message } };
  const total = (todos || []).reduce((acc, row) => acc + (Number(row?.valor) || 0), 0);
  const novoTotal = Math.round((total - (Number(existing.valor) || 0) + parsed.payload.valor) * 100) / 100;
  if (novoTotal < 0) return { status: 400, data: { error: 'saldo insuficiente: com essa alteracao a poupanca ficaria negativa' } };

  const { data, error } = await financeiroRepository(context).from(TABLE_POUPANCA)
    .update(parsed.payload).eq('id', id).select().single();
  if (error) return { status: 500, data: { error: error.message } };
  return {
    status: 200,
    data: { ...(rowOrFirst(data) || {}), tipo_registro: parsed.isResgate ? 'resgate_poupanca' : TIPO_REGISTRO_POUPANCA, total_acumulado: novoTotal },
  };
}

export async function atualizarRegistro(body = {}, context = {}) {
  const parsed = payloadUpdateFinanceiro(body);
  if (parsed.error) return { status: 400, data: { error: parsed.error } };

  const table = tableForTipoRegistro(parsed.tipo_registro);
  const originalTipoRegistro = body.original_tipo_registro
    ? inferTipoRegistro({ tipo_registro: body.original_tipo_registro })
    : parsed.tipo_registro;
  const originalTable = tableForTipoRegistro(originalTipoRegistro);

  if (originalTipoRegistro && originalTable !== table) {
    const insertParsed = payloadInsertFinanceiro({ ...body, id: undefined, tipo_registro: parsed.tipo_registro });
    if (insertParsed.error) return { status: 400, data: { error: insertParsed.error } };

    const rows = insertParsed.tipo_registro === TIPO_REGISTRO_DESPESA_FIXA && /^\d{4}-\d{2}$/.test(String(body.mes_ano || ''))
      ? buildDespesaFixaInsertPayloads(insertParsed.payload, String(body.mes_ano))
      : [insertParsed.payload];
    const { data, error } = await financeiroRepository(context).rpc('financeiro_realocar_registro', {
      p_user_id: getContextUserId(context), p_source_table: originalTable,
      p_source_id: String(parsed.id), p_target_table: table, p_rows: rows,
    });
    if (error) return financeiroAtomicError(error);
    const insertedRows = Array.isArray(data) ? data : [data];
    const insertedRow = insertedRows.find((row) => String(row?.created_at || '').slice(0,7) === body.mes_ano) || insertedRows[0];
    return { status: 200, data: { ...insertedRow, tipo_registro: parsed.tipo_registro, realocado: true } };
  }

  let existingRow = null;
  if (parsed.tipo_registro === TIPO_REGISTRO_DESPESA_FIXA) {
    const { data: currentRow, error: currentErr } = await financeiroRepository(context).from(table).select('*').eq('id', parsed.id).single();
    if (currentErr) return { status: 500, data: { error: currentErr.message } };
    existingRow = rowOrFirst(currentRow);
  }

  const updatePayload = parsed.tipo_registro === TIPO_REGISTRO_DESPESA_FIXA
    ? applyPendenciaMesMemory(parsed.payload, existingRow, body)
    : parsed.payload;
  const { data, error } = await financeiroRepository(context).from(table).update(updatePayload).eq('id', parsed.id).select().single();
  if (error) return { status: 500, data: { error: error.message } };

  const turningParcelasOff = parsed.tipo_registro === TIPO_REGISTRO_DESPESA_FIXA
    && body.parcelas !== undefined
    && !(body.parcelas === true || body.parcelas === 'true');

  const turningContaFixaOff = parsed.tipo_registro === TIPO_REGISTRO_DESPESA_FIXA
    && body.conta_fixa !== undefined
    && !(body.conta_fixa === true || body.conta_fixa === 'true')
    && (existingRow?.conta_fixa === true || existingRow?.conta_fixa === 'true');

  if (turningParcelasOff && existingRow && isParcelaRow(existingRow)) {
    try {
      await cleanupFutureParcelas(existingRow, context);
    } catch (cleanupErr) {
      return { status: 500, data: { error: cleanupErr.message } };
    }
  }

  if (turningContaFixaOff && existingRow) {
    try {
      await cleanupFutureContaFixa(existingRow, context);
    } catch (cleanupErr) {
      return { status: 500, data: { error: cleanupErr.message } };
    }
  }

  let row = rowOrFirst(data);
  const mesAnoBody = String(body.mes_ano || mesAnoFromDateLike(existingRow?.created_at) || '').trim();
  const minMesAno = resolveCurrentMesAno(context);
  const canOptInReplicate = parseReplicarFuturoFlag(body)
    && parsed.tipo_registro === TIPO_REGISTRO_DESPESA_FIXA
    && canReplicateContaFixaForMes(mesAnoBody, minMesAno);

  const mergedRow = existingRow ? { ...existingRow, ...row } : row;
  const wantsReplicateContaFixa = canOptInReplicate
    && !turningContaFixaOff
    && !isParcelaRow(mergedRow)
    && (
      (row?.conta_fixa === true || row?.conta_fixa === 'true')
      || (existingRow?.conta_fixa === true || existingRow?.conta_fixa === 'true')
      || body.conta_fixa === true
      || body.conta_fixa === 'true'
    );

  const mergedForParcela = existingRow ? { ...existingRow, ...row } : row;
  const wantsReplicateParcelas = canOptInReplicate
    && !turningParcelasOff
    && isParcelaRow(mergedForParcela);

  if (wantsReplicateContaFixa && existingRow) {
    try {
      row = await replicateContaFixaForward(
        mergedRow,
        {
          descricao: parsed.payload.descricao !== undefined ? parsed.payload.descricao : existingRow.descricao,
          valor: parsed.payload.valor !== undefined ? parsed.payload.valor : existingRow.valor,
          mesAno: mesAnoBody,
          untilMesAno: defaultContaFixaUntilMesAno(mesAnoBody),
          previousDescricao: existingRow.descricao,
        },
        context
      );
    } catch (repErr) {
      return { status: 500, data: { error: repErr.message } };
    }
  }

  if (wantsReplicateParcelas && existingRow) {
    try {
      // Usa a descricao antiga (existingRow) no match sem serie_id; aplica nome/valor novos nas seguintes.
      await propagateParcelaFieldsForward(existingRow, {
        descricao: parsed.payload.descricao !== undefined ? parsed.payload.descricao : existingRow.descricao,
        valor: parsed.payload.valor !== undefined ? parsed.payload.valor : existingRow.valor,
      }, context);
    } catch (repErr) {
      return { status: 500, data: { error: repErr.message } };
    }
  }

  return {
    status: 200,
    data: {
      ...(row || {}),
      tipo_registro: parsed.tipo_registro,
      ...((wantsReplicateContaFixa || wantsReplicateParcelas) ? { replicado_futuro: true } : {}),
    },
  };
}

export async function removerRegistro({ body = {}, query = {} } = {}, context = {}) {
  let tipoRegistro = String(body.tipo_registro || query.tipo_registro || '').trim();
  if (!tipoRegistro) tipoRegistro = inferTipoRegistro({ ...query, ...body });
  const id = body.id ?? query.id;
  if (!id) return { status: 400, data: { error: 'id obrigatorio' } };

  if (!tipoRegistro) {
    const { data: inFin, error: errFin } = await financeiroRepository(context).from(TABLE_FINANCAS).select('id, tipo_gasto, tipo').eq('id', id).limit(1);
    if (errFin) return { status: 500, data: { error: errFin.message } };
    if (Array.isArray(inFin) && inFin.length > 0) {
      const row = inFin[0];
      if (row.tipo === 'receita') {
        tipoRegistro = TIPO_REGISTRO_RECEITA;
      } else {
        tipoRegistro = TIPO_REGISTRO_GASTO_VARIADO;
      }
    }
    if (!tipoRegistro) {
      const { data: inFix, error: errFix } = await financeiroRepository(context).from(TABLE_DESPESAS_FIXAS).select('id').eq('id', id).limit(1);
      if (errFix) return { status: 500, data: { error: errFix.message } };
      if (Array.isArray(inFix) && inFix.length > 0) tipoRegistro = TIPO_REGISTRO_DESPESA_FIXA;
    }
    if (!tipoRegistro) {
      const { data: inPoupa, error: errPoupa } = await financeiroRepository(context).from(TABLE_POUPANCA).select('id').eq('id', id).limit(1);
      if (errPoupa && !isMissingTableError(errPoupa)) return { status: 500, data: { error: errPoupa.message } };
      if (Array.isArray(inPoupa) && inPoupa.length > 0) tipoRegistro = TIPO_REGISTRO_POUPANCA;
    }
    if (!tipoRegistro) {
      const { data: inMeta, error: errMeta } = await financeiroRepository(context).from(TABLE_POUPANCA_METAS).select('id').eq('id', id).limit(1);
      if (errMeta && !isMissingTableError(errMeta)) return { status: 500, data: { error: errMeta.message } };
      if (Array.isArray(inMeta) && inMeta.length > 0) tipoRegistro = TIPO_REGISTRO_META_POUPANCA;
    }
    if (!tipoRegistro) return { status: 404, data: { error: 'registro nao encontrado para exclusao' } };
  }

  if (![
    TIPO_REGISTRO_DESPESA_FIXA,
    TIPO_REGISTRO_GASTO_VARIADO,
    TIPO_REGISTRO_RECEITA,
    TIPO_REGISTRO_POUPANCA,
    TIPO_REGISTRO_META_POUPANCA,
  ].includes(tipoRegistro)) {
    return { status: 400, data: { error: 'tipo_registro invalido' } };
  }

  const table = tableForTipoRegistro(tipoRegistro);

  let currentDespesaFixa = null;
  if (tipoRegistro === TIPO_REGISTRO_DESPESA_FIXA) {
    const { data: currentRow, error: currentErr } = await financeiroRepository(context).from(table).select('*').eq('id', id).single();
    if (currentErr) return { status: 500, data: { error: currentErr.message } };
    currentDespesaFixa = rowOrFirst(currentRow);
  }

  const { error } = await financeiroRepository(context).from(table).delete().eq('id', id);
  if (error) return { status: 500, data: { error: error.message } };

  if (currentDespesaFixa) {
    try {
      if (isParcelaRow(currentDespesaFixa)) {
        await cleanupFutureParcelas(currentDespesaFixa, context);
      }
      if (currentDespesaFixa.conta_fixa === true || currentDespesaFixa.conta_fixa === 'true') {
        await cleanupFutureContaFixa(currentDespesaFixa, context);
      }
    } catch (cleanupErr) {
      return { status: 500, data: { error: cleanupErr.message } };
    }
  }

  return { status: 200, data: { ok: true } };
}
