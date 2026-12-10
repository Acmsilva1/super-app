/**
 * Rolagem compartilhada das listas longas do app.
 *
 * Qualquer lista marcada com data-paginate="<chave>" e com mais de 10 itens
 * fica com altura máxima de 10 linhas e rolagem vertical interna. Listas com
 * até 10 itens não ganham altura fixa nem rolagem. Todos os itens continuam
 * renderizados, então totais e resumos seguem refletindo o conjunto completo.
 *
 * Atributos opcionais:
 * - data-paginate-context: quando muda (mês, filtro, perfil), a rolagem volta ao topo.
 * - data-paginate-viewport (em um ancestral): elemento que rola, usado em tabelas.
 */

export const LIST_VISIBLE_ROWS = 10;

const STYLE_ID = 'list-pager-styles';
const scrollStore = new Map();

const LIST_PAGER_CSS = `
.is-list-paged {
  max-height: var(--list-pager-max-h, none);
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}
`;

export function resetListPage(...keys) {
  keys.forEach((key) => scrollStore.delete(key));
}

export function resetListPagination() {
  scrollStore.clear();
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

function measureRows(viewport, items, rows) {
  const last = items[rows - 1];
  if (!last || typeof last.getBoundingClientRect !== 'function') return;
  const box = viewport.getBoundingClientRect();
  const lastBox = last.getBoundingClientRect();
  if (!box.height && !lastBox.height) return;
  const view = viewport.ownerDocument.defaultView;
  const styles = view?.getComputedStyle ? view.getComputedStyle(viewport) : null;
  const tail = styles ? (parseFloat(styles.paddingBottom) || 0) + (parseFloat(styles.borderBottomWidth) || 0) : 0;
  const height = lastBox.bottom - box.top + viewport.scrollTop + tail;
  if (height > 0) viewport.style.setProperty('--list-pager-max-h', `${Math.ceil(height)}px`);
}

function bindScrollMemory(list, viewport) {
  if (viewport._listPagerScrollBound) return;
  viewport._listPagerScrollBound = true;
  viewport.addEventListener('scroll', () => {
    const entry = scrollStore.get(listKey(list));
    if (entry && entry.context === listContext(list)) entry.scrollTop = viewport.scrollTop;
  }, { passive: true });
}

export function applyListPagination(list, { rows = LIST_VISIBLE_ROWS } = {}) {
  if (!list) return false;
  if (list.querySelector('.is-dragging')) return false;
  const viewport = viewportFor(list);
  const items = listItems(list);
  const key = listKey(list);
  const context = listContext(list);
  const stored = scrollStore.get(key);
  const contextChanged = !stored || stored.context !== context;
  if (contextChanged) scrollStore.set(key, { context, scrollTop: 0 });
  if (items.length <= rows) {
    viewport.classList.remove('is-list-paged');
    viewport.style.removeProperty('--list-pager-max-h');
    return false;
  }
  const firstApply = !viewport.classList.contains('is-list-paged');
  viewport.classList.add('is-list-paged');
  measureRows(viewport, items, rows);
  bindScrollMemory(list, viewport);
  if (contextChanged) viewport.scrollTop = 0;
  else if (firstApply) viewport.scrollTop = scrollStore.get(key).scrollTop || 0;
  return true;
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
    resizeTimer = view.setTimeout(() => scanListPagination(doc.body), 150);
  });
  doc.addEventListener('toggle', (event) => {
    if (event.target?.open) scanListPagination(event.target);
  }, true);
  doc._listPagerObserver = observer;
  return observer;
}

if (typeof window !== 'undefined') {
  window.SuperAppListPager = Object.freeze({ resetListPage, applyListPagination });
}

if (typeof window !== 'undefined' && window.document && !window.__SUPERAPP_LIST_PAGER_MANUAL__) {
  const start = () => installListPagination(window.document);
  if (window.document.body) start();
  else window.document.addEventListener('DOMContentLoaded', start, { once: true });
}
