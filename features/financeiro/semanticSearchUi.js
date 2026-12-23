/**
 * Campo de busca semântica das abas Despesas fixas e Extrato diário.
 *
 * A lista continua sendo renderizada inteira pelo Financeiro; a busca só
 * esconde, reordena e marca as linhas já presentes no DOM. Assim os botões de
 * cada linha (editar, excluir, status) seguem funcionando e o campo não perde
 * o foco enquanto o usuário digita.
 */
import { buildPageNameSuggestions, searchRows } from './semanticSearch.js';
import { applyListPagination } from '../../components/list-pager.js';
import { escapeHtml } from '../app/shared.js';

export const FIN_SEARCH_SCOPES = Object.freeze({
  fixas: {
    lists: ['ul[data-paginate="fin-fixas-pendentes"]', 'ul[data-paginate="fin-fixas-pagas"]'],
    placeholder: 'Buscar despesa fixa (ex.: supermercado, escola)',
    label: 'Buscar despesas fixas por nome',
    noun: ['encontrada', 'encontradas'],
    empty: 'Nenhuma despesa fixa encontrada para',
  },
  extrato: {
    lists: ['ul[data-paginate="fin-extrato"]'],
    placeholder: 'Buscar lançamento (ex.: supermercado, farmácia)',
    label: 'Buscar lançamentos do extrato por nome',
    noun: ['lançamento', 'lançamentos'],
    empty: 'Nenhum lançamento encontrado para',
  },
});

const STYLE_ID = 'fin-search-styles';

/** HTML do campo de busca. O valor é preenchido depois, via propriedade, sem risco de XSS. */
export function renderFinanceSearchHtml(scope) {
  const cfg = FIN_SEARCH_SCOPES[scope];
  if (!cfg) return '';
  const id = `fin-search-${scope}`;
  return `<div class="fin-search" data-fin-search="${scope}" role="search">
                            <div class="fin-search__field">
                                <i class="fas fa-magnifying-glass fin-search__icon" aria-hidden="true"></i>
                                <input type="search" id="${id}" class="fin-search__input" data-fin-search-input="${scope}" placeholder="${escapeHtml(cfg.placeholder)}" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-suggestions" aria-label="${escapeHtml(cfg.label)}" autocomplete="off" spellcheck="false" enterkeyhint="search">
                                <button type="button" class="fin-search__clear" data-fin-search-clear="${scope}" aria-label="Limpar busca" title="Limpar busca" hidden><i class="fas fa-xmark" aria-hidden="true"></i></button>
                                <button type="button" class="fin-search__toggle" data-fin-search-toggle="${scope}" aria-label="Mostrar nomes desta página" title="Nomes desta página" aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}-suggestions"><i class="fas fa-chevron-down" aria-hidden="true"></i></button>
                            </div>
                            <div class="fin-search__suggestions" id="${id}-suggestions" data-fin-search-suggestions="${scope}" hidden>
                                <p class="fin-search__suggestions-title">Nomes desta página</p>
                                <ul class="fin-search__suggestions-list" role="listbox" aria-label="Nomes desta página"></ul>
                            </div>
                            <p class="fin-search__summary" data-fin-search-summary="${scope}" role="status" aria-live="polite" hidden></p>
                        </div>`;
}

function ensureStyles(doc) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const link = doc.createElement('link');
  link.id = STYLE_ID;
  link.rel = 'stylesheet';
  link.href = '/features/financeiro/semanticSearch.css';
  doc.head?.append(link);
}

const rowId = (node) => node.getAttribute('data-finance-row-id');
const PAGINATE_IGNORE = 'data-paginate-ignore';

function setHidden(node, hidden) {
  if (!node) return;
  if (node.hidden !== hidden) node.hidden = hidden;
  if (node.hasAttribute('data-finance-row-id') || node.classList.contains('fin-empty')) {
    if (hidden) node.setAttribute(PAGINATE_IGNORE, '');
    else node.removeAttribute(PAGINATE_IGNORE);
  }
}

function setText(node, text) {
  if (node && node.textContent !== text) node.textContent = text;
}

/**
 * Ordem original das linhas da lista. Linhas novas (ex.: patch de status) entram
 * logo depois da vizinha anterior que já estava na ordem guardada.
 */
function originalOrder(list) {
  const current = [...list.children].filter((child) => !child.hasAttribute('data-fin-search-empty'));
  const previous = (list._finSearchOrder || []).filter((node) => current.includes(node));
  const order = [...previous];
  current.forEach((node, index) => {
    if (order.includes(node)) return;
    let at = 0;
    for (let i = index - 1; i >= 0; i -= 1) {
      const pos = order.indexOf(current[i]);
      if (pos >= 0) { at = pos + 1; break; }
    }
    order.splice(at, 0, node);
  });
  list._finSearchOrder = order;
  if (list._finSearchOrigEmpty === undefined || (list._finSearchOrigEmpty && !current.includes(list._finSearchOrigEmpty))) {
    list._finSearchOrigEmpty = current.find((child) => child.classList.contains('fin-empty')) || null;
  }
  return order;
}

function clearMarks(list) {
  list.querySelectorAll('[data-fin-search-empty]').forEach((node) => node.remove());
  list.querySelectorAll('.fin-search-near').forEach((node) => node.remove());
}

function restoreOrder(list, order) {
  order.forEach((node) => list.append(node));
}

function markNear(node) {
  const meta = node.querySelector('.fin-entry__meta');
  if (!meta || meta.querySelector('.fin-search-near')) return;
  const tag = node.ownerDocument.createElement('span');
  tag.className = 'fin-tag fin-search-near';
  tag.textContent = 'próxima';
  tag.title = 'Relacionada à busca (sinônimo, categoria parecida ou grafia próxima)';
  meta.prepend(tag);
}

function summaryText(scope, result, money) {
  const cfg = FIN_SEARCH_SCOPES[scope];
  const count = result.results.length;
  const noun = count === 1 ? cfg.noun[0] : cfg.noun[1];
  let text = `${count} ${noun} • ${money(result.total)}`;
  if (result.exactCount && result.nearCount) {
    const exata = result.exactCount === 1 ? 'exata' : 'exatas';
    const proxima = result.nearCount === 1 ? 'próxima' : 'próximas';
    text += ` (${result.exactCount} ${exata}, ${result.nearCount} ${proxima})`;
  }
  return text;
}

/**
 * Aplica a busca guardada em el._finSearch às listas da aba atual.
 * deps: { rowsFor(scope) => linhas, money(valor) => texto }
 */
export function applyFinanceSearch(el, deps) {
  if (!el) return null;
  const box = el.querySelector('[data-fin-search]');
  if (!box) return null;
  const scope = box.getAttribute('data-fin-search');
  const cfg = FIN_SEARCH_SCOPES[scope];
  if (!cfg) return null;
  const query = String(el._finSearch?.[scope] || '');
  const input = box.querySelector('[data-fin-search-input]');
  if (input && input.value !== query) input.value = query;
  const clear = box.querySelector('[data-fin-search-clear]');
  const summary = box.querySelector('[data-fin-search-summary]');
  setHidden(clear, !query);

  const rows = deps.rowsFor(scope) || [];
  const result = searchRows(rows, query);
  const rank = new Map();
  result.results.forEach((item, position) => rank.set(String(item.row?.id ?? ''), { position, level: item.level }));

  cfg.lists.forEach((selector) => {
    const list = el.querySelector(selector);
    if (!list) return;
    const order = originalOrder(list);
    clearMarks(list);
    restoreOrder(list, order);
    const entries = [...list.children].filter((child) => child.hasAttribute('data-finance-row-id'));
    if (!result.active) {
      entries.forEach((node) => setHidden(node, false));
      if (list._finSearchOrigEmpty && entries.length) list._finSearchOrigEmpty.remove();
      else if (list._finSearchOrigEmpty) setHidden(list._finSearchOrigEmpty, false);
      return;
    }
    let visible = 0;
    const shown = [];
    entries.forEach((node) => {
      const hit = rank.get(String(rowId(node)));
      setHidden(node, !hit);
      if (!hit) return;
      visible += 1;
      shown.push({ node, position: hit.position, level: hit.level });
      if (hit.level === 'near') markNear(node);
    });
    shown.sort((a, b) => a.position - b.position);
    shown.forEach(({ node }) => list.append(node));
    if (list._finSearchOrigEmpty) setHidden(list._finSearchOrigEmpty, entries.length > 0);
    if (!visible && entries.length) {
      const empty = list.ownerDocument.createElement('li');
      empty.className = 'fin-empty';
      empty.setAttribute('data-fin-search-empty', '');
      empty.textContent = `${cfg.empty} “${query.trim()}”.`;
      list.append(empty);
    }
    });

  cfg.lists.forEach((selector) => {
    const list = el.querySelector(selector);
    if (list) applyListPagination(list);
  });

  if (scope === 'fixas') updateFixasCounts(el, result, rows);

  if (!result.active) {
    setHidden(summary, true);
    setText(summary, '');
  } else {
    setHidden(summary, false);
    setText(summary, result.results.length ? summaryText(scope, result, deps.money) : 'Nenhum resultado para esta busca');
  }
  return result;
}

/** Durante a busca, os contadores de Pendentes/Pagas mostram só o que foi encontrado. */
function updateFixasCounts(el, result, rows) {
  const ids = new Set(result.results.map((item) => String(item.row?.id ?? '')));
  const pool = result.active ? rows.filter((row) => ids.has(String(row?.id ?? ''))) : rows;
  const isPago = (row) => String(row?.status || 'pendente').toLowerCase() === 'pago';
  const pagas = pool.filter(isPago).length;
  const pendentes = pool.length - pagas;
  setText(el.querySelector('#fin-fixas-tab-pendentes .list-split__count'), String(pendentes));
  setText(el.querySelector('#fin-fixas-tab-pagas .list-split__count'), String(pagas));
  setText(el.querySelector('#fin-fixas-panel-pendentes .fin-section-label'), `Pendentes · ${pendentes}`);
  setText(el.querySelector('#fin-fixas-panel-pagas .fin-section-label'), `Pagas · ${pagas}`);
}


const suggestionsOpen = (box) => {
  const menu = box?.querySelector('[data-fin-search-suggestions]');
  return Boolean(menu && !menu.hidden);
};

function setSuggestionsExpanded(box, open) {
  box?.querySelector('[data-fin-search-input]')?.setAttribute('aria-expanded', String(open));
  box?.querySelector('[data-fin-search-toggle]')?.setAttribute('aria-expanded', String(open));
  box?.classList.toggle('is-suggestions-open', open);
}

export function closeFinanceSearchSuggestions(el) {
  const box = el?.querySelector?.('[data-fin-search]');
  const menu = box?.querySelector('[data-fin-search-suggestions]');
  if (!menu) return;
  setHidden(menu, true);
  setSuggestionsExpanded(box, false);
  if (el._finSearchSuggest) el._finSearchSuggest.open = false;
}

/**
 * Monta o menu com os nomes da lista atual da página, filtrados pelo texto digitado.
 * Os itens são criados com textContent, então nomes com HTML aparecem como texto.
 */
export function openFinanceSearchSuggestions(el, deps) {
  const box = el?.querySelector?.('[data-fin-search]');
  if (!box) return [];
  const scope = box.getAttribute('data-fin-search');
  const menu = box.querySelector('[data-fin-search-suggestions]');
  const list = menu?.querySelector('.fin-search__suggestions-list');
  if (!menu || !list) return [];
  const query = String(el._finSearch?.[scope] || '');
  const rows = deps.rowsFor(scope) || [];
  const suggestions = buildPageNameSuggestions(rows, query);
  const doc = list.ownerDocument;
  list.replaceChildren();
  const title = menu.querySelector('.fin-search__suggestions-title');
  setText(title, query.trim() ? `Nomes desta página para “${query.trim()}”` : 'Nomes desta página');
  if (!suggestions.length) {
    const empty = doc.createElement('li');
    empty.className = 'fin-search__suggestion-empty';
    empty.textContent = rows.length ? 'Nenhum nome desta página combina com a busca.' : 'Esta página ainda não tem nomes.';
    list.append(empty);
  }
  suggestions.forEach((item, index) => {
    const li = doc.createElement('li');
    li.setAttribute('role', 'presentation');
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'fin-search__suggestion';
    button.setAttribute('role', 'option');
    button.setAttribute('data-fin-search-suggestion', item.label);
    button.id = `fin-search-${scope}-suggestion-${index}`;
    if (item.level === 'near') button.classList.add('is-near');
    const name = doc.createElement('span');
    name.className = 'fin-search__suggestion-name';
    name.textContent = item.label;
    button.append(name);
    if (item.level === 'near') {
      const near = doc.createElement('span');
      near.className = 'fin-tag fin-search-near';
      near.textContent = 'próxima';
      button.append(near);
    }
    if (item.count > 1) {
      const count = doc.createElement('span');
      count.className = 'fin-search__suggestion-count';
      count.textContent = `${item.count}x`;
      count.title = `Aparece ${item.count} vezes nesta página`;
      button.append(count);
    }
    li.append(button);
    list.append(li);
  });
  setHidden(menu, false);
  setSuggestionsExpanded(box, true);
  el._finSearchSuggest = { open: true, scope };
  return suggestions;
}


function chooseSuggestion(el, deps, scope, label) {
  el._finSearch ||= {};
  el._finSearch[scope] = label;
  closeFinanceSearchSuggestions(el);
  applyFinanceSearch(el, deps);
  const input = el.querySelector(`[data-fin-search-input="${scope}"]`);
  // O foco devolvido ao campo não deve reabrir o menu.
  el._finSearchSuggestSkipFocus = true;
  try {
    input?.focus({ preventScroll: true });
    input?.setSelectionRange(label.length, label.length);
  } catch { /* seleção opcional */ }
  el._finSearchSuggestSkipFocus = false;
}

/**
 * Liga os eventos (uma vez por container) e reaplica a busca depois de cada renderização,
 * devolvendo foco e cursor ao campo se ele estava ativo.
 */
export function mountFinanceSearch(el, deps) {
  if (!el) return;
  const box = el.querySelector('[data-fin-search]');
  if (!box) return;
  ensureStyles(el.ownerDocument);
  el._finSearch ||= {};
  if (!el._finSearchBound) {
    el._finSearchBound = true;
    el.addEventListener('input', (event) => {
      const input = event.target?.closest?.('[data-fin-search-input]');
      if (!input) return;
      const scope = input.getAttribute('data-fin-search-input');
      el._finSearch[scope] = input.value;
      applyFinanceSearch(el, deps);
      openFinanceSearchSuggestions(el, deps);
    });
    el.addEventListener('focusin', (event) => {
      const input = event.target?.closest?.('[data-fin-search-input]');
      if (!input || el._finSearchSuggestSkipFocus) return;
      openFinanceSearchSuggestions(el, deps);
    });
    el.addEventListener('click', (event) => {
      const input = event.target?.closest?.('[data-fin-search-input]');
      if (input && !suggestionsOpen(input.closest('[data-fin-search]'))) openFinanceSearchSuggestions(el, deps);
      const toggle = event.target?.closest?.('[data-fin-search-toggle]');
      if (!toggle) return;
      const box = toggle.closest('[data-fin-search]');
      const scope = toggle.getAttribute('data-fin-search-toggle');
      if (suggestionsOpen(box)) {
        closeFinanceSearchSuggestions(el);
      } else {
        openFinanceSearchSuggestions(el, deps);
        box.querySelector(`[data-fin-search-input="${scope}"]`)?.focus({ preventScroll: true });
      }
    });
    // Mantém o foco no campo: sem isso o blur fecharia o menu antes do clique/toque.
    el.addEventListener('pointerdown', (event) => {
      if (event.target?.closest?.('[data-fin-search-suggestion], [data-fin-search-toggle], [data-fin-search-suggestions]')) event.preventDefault();
    });
    el.addEventListener('mousedown', (event) => {
      if (event.target?.closest?.('[data-fin-search-suggestion], [data-fin-search-toggle], [data-fin-search-suggestions]')) event.preventDefault();
    });
    el.addEventListener('click', (event) => {
      const option = event.target?.closest?.('[data-fin-search-suggestion]');
      if (!option) return;
      const scope = option.closest('[data-fin-search]')?.getAttribute('data-fin-search');
      if (scope) chooseSuggestion(el, deps, scope, option.getAttribute('data-fin-search-suggestion') || '');
    });
    const doc = el.ownerDocument;
    doc.addEventListener('pointerdown', (event) => {
      if (!el.isConnected || !el._finSearchSuggest?.open) return;
      const box = el.querySelector('[data-fin-search]');
      if (box && !box.contains(event.target)) closeFinanceSearchSuggestions(el);
    });
    el.addEventListener('focusout', (event) => {
      const box = el.querySelector('[data-fin-search]');
      if (!box || !el._finSearchSuggest?.open) return;
      const next = event.relatedTarget;
      if (next && box.contains(next)) return;
      // Toque em sugestão não tira o foco (preventDefault); foco indo para fora fecha.
      if (next) closeFinanceSearchSuggestions(el);
    });
    el.addEventListener('click', (event) => {
      const button = event.target?.closest?.('[data-fin-search-clear]');
      if (!button) return;
      const scope = button.getAttribute('data-fin-search-clear');
      el._finSearch[scope] = '';
      applyFinanceSearch(el, deps);
      if (el._finSearchSuggest?.open) openFinanceSearchSuggestions(el, deps);
      el.querySelector(`[data-fin-search-input="${scope}"]`)?.focus();
    });
    el.addEventListener('keydown', (event) => {
      const input = event.target?.closest?.('[data-fin-search-input]');
      if (!input) return;
      const scope = input.getAttribute('data-fin-search-input');
      const box = input.closest('[data-fin-search]');
      if (event.key === 'Escape') {
        event.preventDefault();
        // Primeiro Esc fecha o menu sem mexer no texto; o seguinte limpa a busca.
        if (suggestionsOpen(box)) {
          closeFinanceSearchSuggestions(el);
          return;
        }
        if (!input.value) return;
        el._finSearch[scope] = '';
        applyFinanceSearch(el, deps);
        return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (!suggestionsOpen(box)) openFinanceSearchSuggestions(el, deps);
        const options = [...box.querySelectorAll('[data-fin-search-suggestion]')];
        if (!options.length) return;
        const current = options.findIndex((option) => option.classList.contains('is-active'));
        const step = event.key === 'ArrowDown' ? 1 : -1;
        const next = current < 0 ? (step > 0 ? 0 : options.length - 1) : (current + step + options.length) % options.length;
        options.forEach((option, i) => {
          option.classList.toggle('is-active', i === next);
          option.setAttribute('aria-selected', String(i === next));
        });
        input.setAttribute('aria-activedescendant', options[next].id);
        options[next].scrollIntoView?.({ block: 'nearest' });
        return;
      }
      if (event.key === 'Enter' && suggestionsOpen(box)) {
        const active = box.querySelector('[data-fin-search-suggestion].is-active');
        if (active) {
          event.preventDefault();
          chooseSuggestion(el, deps, scope, active.getAttribute('data-fin-search-suggestion') || '');
        } else {
          closeFinanceSearchSuggestions(el);
        }
      }
    });
  }
  el._finSearchDeps = deps;
  applyFinanceSearch(el, deps);
  // Depois de re-render ou troca de mês, o menu aberto passa a mostrar os nomes da lista atual.
  if (el._finSearchSuggest?.open && el._finSearchSuggest.scope === box.getAttribute('data-fin-search')) {
    openFinanceSearchSuggestions(el, deps);
  } else {
    closeFinanceSearchSuggestions(el);
  }
}

/** Captura o foco do campo de busca antes de a tela ser reescrita. */
export function captureFinanceSearchFocus(el) {
  const active = el?.ownerDocument?.activeElement;
  if (!active || !el.contains(active) || !active.matches?.('[data-fin-search-input]')) return null;
  return { scope: active.getAttribute('data-fin-search-input'), start: active.selectionStart, end: active.selectionEnd };
}

export function restoreFinanceSearchFocus(el, saved) {
  if (!saved || !el) return;
  const input = el.querySelector(`[data-fin-search-input="${saved.scope}"]`);
  if (!input) return;
  input.focus({ preventScroll: true });
  try { input.setSelectionRange(saved.start, saved.end); } catch { /* type=search aceita seleção */ }
}
