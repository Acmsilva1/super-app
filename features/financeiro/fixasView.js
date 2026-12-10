/**
 * Renderização pura das despesas fixas: dados entram, HTML sai.
 * Sem DOM, sem `this` e sem relógio, para poder ser testada em Node.
 */

const asBool = (value) => value === true || String(value || '').toLowerCase() === 'true';

export function isPendenteMes(row) {
  return asBool(row?.pendente_mes);
}

export function isPago(row) {
  return String(row?.status || 'pendente').toLowerCase() === 'pago';
}

const stampFixa = (row) => String(row?.created_at || row?.data_lancamento || '');

export function sortFixas(rows) {
  return [...rows].sort((a, b) => {
    const da = stampFixa(a);
    const db = stampFixa(b);
    if (da !== db) return db.localeCompare(da);
    return Number(b.valor || 0) - Number(a.valor || 0);
  });
}

const sumValor = (rows) => rows.reduce((sum, row) => sum + Number(row.valor || 0), 0);

/** Separa as fixas em pendentes e pagas (já ordenadas) e calcula os totais de cada lado. */
export function splitFixas(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const pendentes = sortFixas(list.filter((row) => !isPago(row)));
  const pagas = sortFixas(list.filter(isPago));
  return {
    pendentes,
    pagas,
    totalPendente: sumValor(pendentes),
    totalPago: sumValor(pagas),
  };
}

/** Lado em que a linha aparece na tela: igual ao critério usado por `splitFixas`. */
export function fixaSide(row) {
  return isPago(row) ? 'pagas' : 'pendentes';
}

export function renderRowActions(row, tipoRegistro, { allowEdit = true, pendingToggle = false } = {}, { escapeHtml }) {
  const safeId = escapeHtml(String(row?.id ?? ''));
  const safeTipo = escapeHtml(String(tipoRegistro || ''));
  const pendenteMes = isPendenteMes(row);
  const editBtn = allowEdit
    ? `<button type="button" class="fin-icon-btn" data-action="financeiro-edit" data-id="${safeId}" data-tipo-registro="${safeTipo}" aria-label="Editar" title="Editar"><i class="fas fa-pen" aria-hidden="true"></i></button>`
    : '';
  const pendingBtn = pendingToggle
    ? `<button type="button" class="fin-icon-btn ${pendenteMes ? 'is-active' : ''}" data-action="financeiro-toggle-pendente-mes" data-id="${safeId}" data-pendente-mes="${pendenteMes ? 'true' : 'false'}" aria-label="${pendenteMes ? 'Remover pendência do mês' : 'Marcar pendente no mês'}" title="${pendenteMes ? 'Remover pendência do mês' : 'Marcar pendente no mês'}"><i class="fas fa-xmark" aria-hidden="true"></i></button>`
    : '';
  return `<span class="fin-entry__actions">${editBtn}${pendingBtn}<button type="button" class="fin-icon-btn" data-action="financeiro-delete" data-id="${safeId}" data-tipo-registro="${safeTipo}" aria-label="Excluir" title="Excluir"><i class="fas fa-trash" aria-hidden="true"></i></button></span>`;
}

/**
 * HTML de uma linha de despesa fixa.
 * deps: { escapeHtml, money, parsePendenciaMesDescricao }
 */
export function renderFixaRow(row, deps) {
  const { escapeHtml, money, parsePendenciaMesDescricao } = deps;
  const pendenteMes = isPendenteMes(row);
  const statusRaw = pendenteMes ? 'pendente' : String(row.status || 'pendente').toLowerCase();
  const paid = statusRaw === 'pago';
  const pt = Number(row.parcela_total ?? 0);
  const pa = Number(row.parcela_atual ?? 0);
  const hasParcelas = Number.isFinite(pt) && Number.isFinite(pa) && pt > 0 && pa > 0 && pa <= pt;
  const isContaFixa = asBool(row?.conta_fixa);
  const pendenciaOrigem = parsePendenciaMesDescricao(row.descricao);
  const titulo = pendenciaOrigem.isPendencia ? pendenciaOrigem.titulo : String(row.descricao || '');
  const tags = [
    hasParcelas ? `<span class="fin-tag">Parcela ${escapeHtml(String(pa))} de ${escapeHtml(String(pt))}</span>` : '',
    !hasParcelas && isContaFixa ? '<span class="fin-tag">Conta fixa</span>' : '',
    pendenciaOrigem.isPendencia ? `<span class="fin-tag fin-tag--pos">Pendência de ${escapeHtml(pendenciaOrigem.mesNome)}</span>` : '',
    pendenteMes ? '<span class="fin-tag fin-tag--neg">Pendente no mês</span>' : '',
  ].join('');
  return `<li class="fin-entry ${paid ? 'is-status-paid' : 'is-status-pending'}" data-finance-row-id="${escapeHtml(String(row.id ?? ''))}">
                        <div class="fin-entry__main">
                            <span class="fin-entry__title" title="${escapeHtml(row.descricao || '')}">${escapeHtml(titulo)}</span>
                            <span class="fin-entry__meta">${tags}${renderRowActions(row, 'despesa_fixa', { pendingToggle: true }, { escapeHtml })}</span>
                        </div>
                        <div class="fin-entry__side">
                            <span class="fin-entry__value">${money(row.valor)}</span>
                            <button type="button" class="fin-status ${paid ? 'is-paid' : 'is-pending'}" data-action="financeiro-toggle-status" data-id="${escapeHtml(String(row.id ?? ''))}" data-status-atual="${statusRaw}" aria-label="Status ${paid ? 'pago' : 'pendente'}. Toque para alternar">${paid ? 'Pago' : 'Pendente'}</button>
                        </div>
                    </li>`;
}

export function renderFixasEmpty(side, { escapeHtml }) {
  const text = side === 'pagas' ? 'Nenhuma despesa paga.' : 'Nenhuma despesa pendente.';
  return `<li class="fin-empty">${escapeHtml(text)}</li>`;
}

/** Conteúdo de uma lista (`<ul>`): as linhas ou o aviso de vazio. */
export function renderFixasList(rows, side, deps) {
  return rows.length ? rows.map((row) => renderFixaRow(row, deps)).join('') : renderFixasEmpty(side, deps);
}

/** Contadores e totais mostrados nas abas, nos rótulos e no rodapé. */
export function fixasSummary(rows, money) {
  const { pendentes, pagas, totalPendente, totalPago } = splitFixas(rows);
  return {
    pendentesCount: pendentes.length,
    pagasCount: pagas.length,
    pagoLabel: `Pago ${money(totalPago)}`,
    pendenteLabel: `Pendente ${money(totalPendente)}`,
  };
}

const ANTERIOR = 'pendente_mes_anterior';

/**
 * Patch otimista do botão Pago/Pendente. Ao pagar, guarda a pendência do mês
 * (quando a linha já traz a coluna); ao desmarcar, devolve a pendência guardada.
 */
export function fixaStatusOptimisticPatch(row, nextStatus) {
  const hasMemory = Boolean(row) && ANTERIOR in row;
  if (nextStatus === 'pago') {
    const patch = { status: 'pago', pendente_mes: false };
    if (hasMemory && !isPago(row)) patch[ANTERIOR] = isPendenteMes(row);
    return patch;
  }
  const patch = { status: 'pendente' };
  if (hasMemory && isPago(row)) {
    patch.pendente_mes = asBool(row[ANTERIOR]);
    patch[ANTERIOR] = null;
  }
  return patch;
}

/** Campos em que a resposta do servidor diverge da linha local, ou null se nada mudou. */
export function fixaStatusServerPatch(row, saved) {
  if (!row || !saved || typeof saved !== 'object') return null;
  const patch = {};
  if (saved.status !== undefined && String(saved.status).toLowerCase() !== String(row.status || '').toLowerCase()) patch.status = saved.status;
  if (saved.pendente_mes !== undefined && asBool(saved.pendente_mes) !== isPendenteMes(row)) patch.pendente_mes = asBool(saved.pendente_mes);
  if (ANTERIOR in saved && saved[ANTERIOR] !== row[ANTERIOR]) patch[ANTERIOR] = saved[ANTERIOR];
  return Object.keys(patch).length ? patch : null;
}
