/**
 * Lista de compras: funções puras (dados entram, HTML sai). Sem DOM, sem `this`.
 */
import { escapeHtml } from '../app/shared.js';

export function isComprado(val) {
  if (val === true || val === 1 || val === '1') return true;
  if (val === false || val === 0 || val === '0' || val == null || val === '') return false;
  if (typeof val === 'string') {
      const normalized = val.trim().toLowerCase();
      if (normalized === 'true' || normalized === 't') return true;
      if (normalized === 'false' || normalized === 'f') return false;
  }
  return Boolean(val);
}

export function defaultCategorias() {
  return ['Limpeza', 'Higiene', 'Feira', 'Essencial', 'Gelados'];
}

export function sortRows(rows) {
  return [...(rows || [])].sort((a, b) => {
      const pa = Number(a?.posicao);
      const pb = Number(b?.posicao);
      const aPos = Number.isFinite(pa) ? pa : Number.MAX_SAFE_INTEGER;
      const bPos = Number.isFinite(pb) ? pb : Number.MAX_SAFE_INTEGER;
      if (aPos !== bPos) return aPos - bPos;
      return (Number(a?.id) || 0) - (Number(b?.id) || 0);
  });
}

export function filterRows(rows, filtro) {
  if (!filtro || filtro === 'todos') return [...(rows || [])];
  return (rows || []).filter((row) => row?.categoria === filtro);
}

export function categoriaSlug(categoria) {
  const map = {
      Limpeza: 'limpeza',
      Higiene: 'higiene',
      Feira: 'feira',
      Essencial: 'essencial',
      Gelados: 'gelados'
  };
  return map[String(categoria || '').trim()] || '';
}

export function qtyTag(r) {
  const qtd = Math.max(1, Number(r?.quantidade || 1));
  const unidade = String(r?.unidade_medida || '').trim();
  if (qtd > 1 && unidade) return `x${qtd} ${unidade}`;
  if (qtd > 1) return `x${qtd}`;
  if (unidade) return unidade;
  return '';
}

export function itemMeta(r) {
  return r?.categoria ? String(r.categoria) : '';
}

export function renderItemRow(r) {
  const comprado = isComprado(r?.comprado);
  const id = escapeHtml(String(r?.id ?? ''));
  const nomeRaw = String(r?.item || '');
  const nome = escapeHtml(nomeRaw);
  const qty = qtyTag(r);
  const meta = itemMeta(r);
  const catSlug = categoriaSlug(r?.categoria);
  const metaClass = catSlug ? ` lc-cat lc-cat--${catSlug}` : (meta ? ' lc-cat' : '');
  return `<li class="lc-item${comprado ? ' is-done' : ''}" data-id="${id}" data-posicao="${escapeHtml(String(r?.posicao ?? ''))}">
                    <button type="button" class="lc-item__drag" data-lista-drag data-id="${id}" aria-label="Arrastar ${nome}" title="Arrastar para reordenar"><i class="fas fa-grip-vertical" aria-hidden="true"></i></button>
                    <label class="lc-check">
                        <input type="checkbox" class="lc-check__input" data-lista-check data-id="${id}" ${comprado ? 'checked' : ''} aria-label="${comprado ? 'Desmarcar' : 'Marcar'} ${nome}" />
                        <span class="lc-check__box" aria-hidden="true"><i class="fas fa-check"></i></span>
                    </label>
                    <div class="lc-item__body">
                        <div class="lc-item__main">
                            <textarea class="lc-item__text" data-lista-text data-id="${id}" rows="1" maxlength="120" autocomplete="off" enterkeyhint="done" aria-label="Editar ${nome}">${nome}</textarea>
                            ${qty ? `<span class="lc-item__qty" title="Quantidade">${escapeHtml(qty)}</span>` : ''}
                        </div>
                        ${meta ? `<span class="lc-item__meta${metaClass}">${escapeHtml(meta)}</span>` : ''}
                    </div>
                    <button type="button" class="lc-item__edit" data-lista-edit data-id="${id}" aria-label="Editar ${nome}" title="Editar item"><i class="fas fa-pen" aria-hidden="true"></i></button>
                    <button type="button" class="lc-item__del" data-lista-delete data-id="${id}" aria-label="Excluir ${nome}" title="Excluir"><i class="fas fa-xmark" aria-hidden="true"></i></button>
                </li>`;
}

/** Divide as linhas em pendentes e marcadas, já filtradas e ordenadas. */
export function partitionRows(rows, filtro = 'todos') {
  const sorted = filterRows(sortRows(rows), filtro);
  return {
    pendentes: sorted.filter((row) => !isComprado(row?.comprado)),
    marcados: sorted.filter((row) => isComprado(row?.comprado)),
  };
}

/** Agrupa os itens pela ordem das categorias; itens sem categoria conhecida vão ao fim. */
export function groupRows(rows, categorias) {
  const ordem = Array.isArray(categorias) && categorias.length ? categorias : defaultCategorias();
  const buckets = new Map(ordem.map((nome) => [nome, []]));
  const semCategoria = [];
  for (const row of sortRows(rows)) {
    const categoria = row?.categoria;
    if (categoria && buckets.has(categoria)) buckets.get(categoria).push(row);
    else semCategoria.push(row);
  }
  return [...ordem.flatMap((nome) => buckets.get(nome) || []), ...semCategoria];
}

/** Categorias efetivas: as do servidor quando existem, senão as padrão. */
export function effectiveCategorias(categorias) {
  return Array.isArray(categorias) && categorias.length ? categorias : defaultCategorias();
}

/** HTML completo da tela. state: { rows, categorias, filter, doneOpen } */
export function renderListaScreen({ rows, categorias, filter, doneOpen }) {
  const filtro = filter || 'todos';
  const list = Array.isArray(rows) ? rows : [];
  const { pendentes, marcados } = partitionRows(list, filtro);
  const open = doneOpen !== false;
  const doneLabel = `${marcados.length} ${marcados.length === 1 ? 'item marcado' : 'itens marcados'}`;
  const filters = [{ id: 'todos', label: 'Todos' }, ...effectiveCategorias(categorias).map((nome) => ({ id: nome, label: nome }))];
  const emptyMessage = list.length
      ? (filtro === 'todos'
          ? 'Tudo marcado. Toque em + para adicionar mais itens.'
          : `Nenhum item em ${filtro}.`)
      : 'Lista vazia. Toque em + no cabeçalho para adicionar um item.';
  return `
                    <div class="fin-bank lc-shell">
                        <div class="fin-topbar">
                            <div class="fin-topbar__inner">
                                <h2 class="fin-topbar__title">Lista de compras</h2>
                                <button type="button" class="fin-topbar__add" data-lista-action="add" aria-label="Adicionar item" title="Adicionar item"><i class="fas fa-plus" aria-hidden="true"></i></button>
                                <button type="button" class="lc-action-btn" data-lista-action="agrupar" aria-label="Agrupar por categoria" title="Agrupar itens da mesma categoria"${list.length > 1 ? '' : ' disabled'}><i class="fas fa-layer-group" aria-hidden="true"></i><span>Agrupar</span></button>
                                <button type="button" class="fin-icon-btn lc-top-btn" data-lista-action="reset" aria-label="Desmarcar tudo" title="Desmarcar tudo"${marcados.length ? '' : ' disabled'}><i class="fas fa-rotate-left" aria-hidden="true"></i></button>
                                <button type="button" class="fin-icon-btn lc-top-btn" data-lista-action="delete-all" aria-label="Apagar todos" title="Apagar todos"${list.length ? '' : ' disabled'}><i class="fas fa-trash" aria-hidden="true"></i></button>
                            </div>
                            <div class="lc-filters" role="tablist" aria-label="Filtrar por categoria">
                                ${filters.map((entry) => {
                          const slug = entry.id === 'todos' ? '' : categoriaSlug(entry.id);
                          const catClass = slug ? ` lc-filter--${slug}` : '';
                          return `<button type="button" role="tab" class="lc-filter${catClass}${filtro === entry.id ? ' is-active' : ''}" data-lista-filter="${escapeHtml(entry.id)}" aria-selected="${filtro === entry.id}">${escapeHtml(entry.label)}</button>`;
                      }).join('')}
                            </div>
                        </div>
                        <div class="fin-body"><div class="fin-body__inner">
                            ${pendentes.length ? `<ul class="fin-list lc-list" data-lista-sortable="pendentes" data-paginate="lc-pendentes" data-paginate-context="${escapeHtml(filtro)}" aria-label="Itens pendentes">${pendentes.map((r) => renderItemRow(r)).join('')}</ul>` : ''}
                            ${pendentes.length ? '' : `<p class="lc-empty">${escapeHtml(emptyMessage)}</p>`}
                            ${marcados.length ? `
                                <button type="button" class="lc-done-toggle" data-lista-action="toggle-done" aria-expanded="${open}">
                                    <i class="fas fa-chevron-${open ? 'down' : 'right'}" aria-hidden="true"></i>
                                    <span>${doneLabel}</span>
                                </button>
                                ${open ? `<ul class="fin-list lc-list lc-list--done" data-lista-sortable="marcados" data-paginate="lc-marcados" data-paginate-context="${escapeHtml(filtro)}" aria-label="Itens marcados">${marcados.map((r) => renderItemRow(r)).join('')}</ul>` : ''}` : ''}
                        </div></div>
                        <div class="fin-footer"><div class="fin-footer__inner"><div class="fin-footer__row">
                            <div class="fin-footer__item"><span class="fin-footer__label">Pendentes</span><span class="fin-footer__value">${pendentes.length}</span></div>
                            <div class="fin-footer__item"><span class="fin-footer__label">Marcados</span><span class="fin-footer__value is-pos">${marcados.length}</span></div>
                        </div></div></div>
                    </div>
                `;
}
