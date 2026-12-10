/**
 * Paginação compartilhada das listas do app.
 *
 * Qualquer lista marcada com data-paginate="<chave>" passa a exibir 10 itens
 * por página, com controles de página logo abaixo e a área da lista limitada
 * à altura de 10 linhas (rolagem interna, sem esticar a tela).
 *
 * Atributos opcionais:
 * - data-paginate-context: quando muda (mês, filtro, perfil), volta à página 1.
 * - data-paginate-label: nome da lista para leitores de tela.
 * - data-paginate-viewport (em um ancestral): elemento que rola, usado em tabelas.
 *
 * Os itens continuam no DOM, então totais e resumos calculados pelas telas
 * seguem refletindo o conjunto completo.
 */

export const LIST_PAGE_SIZE = 10;

const STYLE_ID = 'list-pager-styles';
const HIDDEN_ATTR = 'data-pager-hidden';
const pageStore = new Map();
const rowHeightStore = new Map();

const LIST_PAGER_CSS = `
[data-paginate] > [${HIDDEN_ATTR}] { display: none !important; }
.is-list-paged {
  max-height: var(--list-pager-max-h, none);
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}
.list-pager {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: .5rem;
  margin: .65rem 0 1rem;
  padding: .6rem;
  border: 1px solid rgba(148, 163, 184, .25);
  border-radius: 1rem;
  background: rgba(255, 255, 255, .96);
  color: #1b1d21;
  box-shadow: 0 6px 18px rgba(0, 0, 0, .12);
}
.list-pager__pages { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: .35rem; }
.list-pager__btn {
  min-width: 44px;
  min-height: 44px;
  padding: 0 .85rem;
  border: 1px solid rgba(148, 163, 184, .4);
  border-radius: .75rem;
  background: #fff;
  color: #1b1d21;
  font: inherit;
  font-size: .9rem;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
.list-pager__btn:hover:not(:disabled) { border-color: #0ea5e9; }
.list-pager__btn:focus-visible { outline: 2px solid #0284c7; outline-offset: 2px; }
.list-pager__btn:disabled { opacity: .4; cursor: default; }
.list-pager__btn[aria-current="page"] { border-color: #0369a1; background: #0369a1; color: #fff; }
.list-pager__gap { min-width: 1.25rem; text-align: center; opacity: .6; }
.list-pager__range { flex-basis: 100%; margin: 0; text-align: center; font-size: .8rem; color: #475569; }
@media (max-width: 640px) {
  .list-pager__pages { order: -1; flex-basis: 100%; }
  .list-pager__prev, .list-pager__next { flex: 1 1 0; }
}
`;

export function paginateRange(totalItems, page = 1, pageSize = LIST_PAGE_SIZE) {
  const size = Math.max(1, Number(pageSize) || LIST_PAGE_SIZE);
  const total = Math.max(0, Number(totalItems) || 0);
  const totalPages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(totalPages, Math.max(1, Math.trunc(Number(page)) || 1));
  const start = (current - 1) * size;
  return { page: current, totalPages, totalItems: total, start, end: Math.min(total, start + size) };
}

export function pagerPageNumbers(currentPage, totalPages) {
  const wanted = new Set([1, totalPages, currentPage - 1, currentPage, currentPage + 1]);
  const pages = [...wanted].filter((page) => page >= 1 && page <= totalPages).sort((a, b) => a - b);
  const out = [];
  pages.forEach((page, index) => {
    if (index > 0 && page - pages[index - 1] > 1) out.push(null);
    out.push(page);
  });
  return out;
}

export function getStoredPage(key, context = '') {
  const entry = pageStore.get(key);
  if (!entry || entry.context !== context) return 1;
  return entry.page;
}

export function setStoredPage(key, context, page) {
  pageStore.set(key, { context, page });
}

export function resetListPage(...keys) {
  keys.forEach((key) => pageStore.delete(key));
}

export function resetListPagination() {
  pageStore.clear();
  rowHeightStore.clear();
}

function listItems(list) {
  return [...list.children].filter((node) => !node.hasAttribute('data-paginate-ignore'));
}

function listKey(list) {
  return list.getAttribute('data-paginate') || 'lista';
}

function listContext(list) {
  return list.getAttribute('data-paginate-context') || '';
}

function viewportFor(list) {
  return list.closest('[data-paginate-viewport]') || list;
}

function makeButton(doc, { label, text, page, current = false, disabled = false, className = '' }) {
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = `list-pager__btn${className ? ` ${className}` : ''}`;
  button.textContent = text;
  button.setAttribute('aria-label', label);
  button.dataset.listPage = String(page);
  if (current) button.setAttribute('aria-current', 'page');
  if (disabled) button.disabled = true;
  return button;
}

function renderNav(nav, list, range) {
  const doc = nav.ownerDocument;
  const label = list.getAttribute('data-paginate-label') || list.getAttribute('aria-label') || 'lista';
  nav.setAttribute('aria-label', `Páginas de ${label}`);
  const prev = makeButton(doc, { label: 'Página anterior', text: '‹ Anterior', page: range.page - 1, disabled: range.page <= 1, className: 'list-pager__prev' });
  const next = makeButton(doc, { label: 'Próxima página', text: 'Próxima ›', page: range.page + 1, disabled: range.page >= range.totalPages, className: 'list-pager__next' });
  const pages = doc.createElement('div');
  pages.className = 'list-pager__pages';
  pagerPageNumbers(range.page, range.totalPages).forEach((page) => {
    if (page === null) {
      const gap = doc.createElement('span');
      gap.className = 'list-pager__gap';
      gap.setAttribute('aria-hidden', 'true');
      gap.textContent = '…';
      pages.appendChild(gap);
      return;
    }
    pages.appendChild(makeButton(doc, { label: `Página ${page}`, text: String(page), page, current: page === range.page }));
  });
  const status = doc.createElement('p');
  status.className = 'list-pager__range';
  status.setAttribute('aria-live', 'polite');
  status.textContent = `${range.start + 1}–${range.end} de ${range.totalItems}`;
  nav.replaceChildren(prev, pages, next, status);
}

function measureRows(list, viewport, items, range, pageSize) {
  if (range.end - range.start < pageSize) return;
  const last = items[range.end - 1];
  if (typeof last.getBoundingClientRect !== 'function') return;
  const view = viewport.ownerDocument.defaultView;
  const box = viewport.getBoundingClientRect();
  const lastBox = last.getBoundingClientRect();
  if (!box.height && !lastBox.height) return;
  const styles = view?.getComputedStyle ? view.getComputedStyle(viewport) : null;
  const tail = styles ? (parseFloat(styles.paddingBottom) || 0) + (parseFloat(styles.borderBottomWidth) || 0) : 0;
  const height = lastBox.bottom - box.top + viewport.scrollTop + tail;
  if (!(height > 0)) return;
  const key = listKey(list);
  const stable = Math.max(height, rowHeightStore.get(key) || 0);
  rowHeightStore.set(key, stable);
  viewport.style.setProperty('--list-pager-max-h', `${Math.ceil(stable) + 1}px`);
}

function clearPagination(list, viewport) {
  listItems(list).forEach((item) => item.removeAttribute(HIDDEN_ATTR));
  viewport.classList.remove('is-list-paged');
  viewport.style.removeProperty('--list-pager-max-h');
  if (list._listPagerNav) {
    list._listPagerNav.remove();
    list._listPagerNav = null;
  }
}

export function applyListPagination(list, { pageSize = LIST_PAGE_SIZE } = {}) {
  if (!list) return null;
  if (list.querySelector('.is-dragging')) return null;
  const viewport = viewportFor(list);
  const items = listItems(list);
  const key = listKey(list);
  const context = listContext(list);
  if (pageStore.get(key)?.context !== context) setStoredPage(key, context, 1);
  if (items.length <= pageSize) {
    clearPagination(list, viewport);
    return null;
  }
  const range = paginateRange(items.length, getStoredPage(key, context), pageSize);
  setStoredPage(key, context, range.page);
  items.forEach((item, index) => {
    if (index >= range.start && index < range.end) item.removeAttribute(HIDDEN_ATTR);
    else item.setAttribute(HIDDEN_ATTR, '');
  });
  viewport.classList.add('is-list-paged');

  let nav = list._listPagerNav;
  if (!nav || !nav.isConnected) {
    nav = list.ownerDocument.createElement('div');
    nav.className = 'list-pager';
    nav.setAttribute('role', 'navigation');
    nav.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-list-page]');
      if (!button || button.disabled) return;
      event.preventDefault();
      goToListPage(list, Number(button.dataset.listPage), { pageSize, focus: true });
    });
    list._listPagerNav = nav;
  }
  if (nav.previousElementSibling !== viewport) viewport.after(nav);
  const signature = `${range.page}/${range.totalPages}/${range.totalItems}`;
  if (nav.dataset.signature !== signature) {
    renderNav(nav, list, range);
    nav.dataset.signature = signature;
  }
  measureRows(list, viewport, items, range, pageSize);
  return range;
}

export function goToListPage(list, page, { pageSize = LIST_PAGE_SIZE, focus = false } = {}) {
  setStoredPage(listKey(list), listContext(list), page);
  const range = applyListPagination(list, { pageSize });
  const viewport = viewportFor(list);
  viewport.scrollTop = 0;
  if (typeof viewport.scrollIntoView === 'function' && typeof viewport.getBoundingClientRect === 'function' && viewport.getBoundingClientRect().top < 0) {
    viewport.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  if (focus && list._listPagerNav) {
    const target = list._listPagerNav.querySelector('[aria-current="page"]');
    target?.focus({ preventScroll: true });
  }
  return range;
}

export function scanListPagination(root) {
  if (!root?.querySelectorAll) return;
  if (root.matches?.('[data-paginate]')) applyListPagination(root);
  root.querySelectorAll('[data-paginate]').forEach((list) => applyListPagination(list));
}

export function ensureListPagerStyles(doc = globalThis.document) {
  if (!doc?.head || doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = LIST_PAGER_CSS;
  doc.head.appendChild(style);
}

export function installListPagination(doc = globalThis.document) {
  if (!doc?.body || doc._listPagerObserver) return doc?._listPagerObserver || null;
  ensureListPagerStyles(doc);
  scanListPagination(doc.body);
  const view = doc.defaultView || globalThis;
  if (typeof view.MutationObserver !== 'function') return null;
  const pending = new Set();
  let scheduled = false;
  const flush = () => {
    scheduled = false;
    const lists = [...pending];
    pending.clear();
    lists.forEach((list) => { if (list.isConnected) applyListPagination(list); });
  };
  const queue = (list) => {
    pending.add(list);
    if (scheduled) return;
    scheduled = true;
    (view.queueMicrotask || ((fn) => Promise.resolve().then(fn)))(flush);
  };
  const observer = new view.MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      const target = mutation.target;
      if (target.nodeType === 1 && target.matches('[data-paginate]')) queue(target);
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType !== 1) return;
        if (node.matches('[data-paginate]')) queue(node);
        node.querySelectorAll?.('[data-paginate]').forEach(queue);
      });
    });
  });
  observer.observe(doc.body, { childList: true, subtree: true });
  let resizeTimer = 0;
  view.addEventListener?.('resize', () => {
    view.clearTimeout(resizeTimer);
    resizeTimer = view.setTimeout(() => {
      rowHeightStore.clear();
      scanListPagination(doc.body);
    }, 150);
  });
  doc.addEventListener('toggle', (event) => {
    if (event.target?.open) scanListPagination(event.target);
  }, true);
  doc._listPagerObserver = observer;
  return observer;
}

if (typeof window !== 'undefined') {
  window.SuperAppListPager = Object.freeze({ resetListPage, goToListPage, applyListPagination });
}

if (typeof window !== 'undefined' && window.document && !window.__SUPERAPP_LIST_PAGER_MANUAL__) {
  const start = () => installListPagination(window.document);
  if (window.document.body) start();
  else window.document.addEventListener('DOMContentLoaded', start, { once: true });
}
