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
 *
 * A caixa nunca passa do espaço visível: a altura é o menor valor entre 10
 * linhas e o espaço entre o topo da caixa e o rodapé fixo da tela. Assim a
 * página não ganha uma segunda rolagem e nenhuma linha fica atrás do rodapé.
 * O CSS usa 100dvh e o JS só mede o deslocamento (topo + rodapé + margem).
 */

export const LIST_VISIBLE_ROWS = 10;

export const LIST_FIT_MARGIN = 8;
export const LIST_MIN_FIT_ROWS = 3;

const STYLE_ID = 'list-pager-styles';
const FOOTER_SELECTOR = '.fin-footer, footer, [data-list-pager-footer]';
const scrollStore = new Map();

const LIST_PAGER_CSS = `
.is-list-paged {
  max-height: var(--list-pager-max-h, none);
  max-height: min(var(--list-pager-max-h, 100000px), max(var(--list-pager-min-h, 0px), calc(100vh - var(--list-pager-offset, 0px))));
  max-height: min(var(--list-pager-max-h, 100000px), max(var(--list-pager-min-h, 0px), calc(100dvh - var(--list-pager-offset, 0px))));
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
  if (height <= 0) return;
  const rowsHeight = Math.ceil(height);
  viewport.style.setProperty('--list-pager-max-h', `${rowsHeight}px`);
  viewport.style.setProperty('--list-pager-min-h', `${Math.ceil((rowsHeight * LIST_MIN_FIT_ROWS) / rows)}px`);
  return rowsHeight;
}

function styleOf(el) {
  const view = el.ownerDocument?.defaultView;
  return view?.getComputedStyle ? view.getComputedStyle(el) : null;
}

function scrollParentOf(el) {
  const doc = el.ownerDocument;
  for (let node = el.parentElement; node && node !== doc.body && node !== doc.documentElement; node = node.parentElement) {
    const styles = styleOf(node);
    if (styles && /(auto|scroll|overlay)/.test(styles.overflowY)) return node;
  }
  return doc.scrollingElement || doc.documentElement;
}

function isDocumentScroller(scroller) {
  const doc = scroller.ownerDocument;
  return scroller === doc.scrollingElement || scroller === doc.documentElement || scroller === doc.body;
}

function fixedFooterTop(viewport, box, viewHeight) {
  const scope = viewport.closest('.app-window') || viewport.ownerDocument.body;
  let limit = viewHeight;
  scope.querySelectorAll(FOOTER_SELECTOR).forEach((footer) => {
    const styles = styleOf(footer);
    if (!styles || (styles.position !== 'fixed' && styles.position !== 'sticky')) return;
    if (styles.display === 'none' || styles.visibility === 'hidden') return;
    const rect = footer.getBoundingClientRect();
    if (!rect.height || rect.height > viewHeight / 2 || rect.bottom < viewHeight - 2) return;
    if (rect.right <= box.left || rect.left >= box.right) return;
    limit = Math.min(limit, rect.top);
  });
  return limit;
}

function fitToViewport(viewport, rowsHeight) {
  const view = viewport.ownerDocument?.defaultView;
  viewport.style.removeProperty('--list-pager-offset');
  if (!view || !rowsHeight || !viewport.getClientRects?.().length) return;
  const viewHeight = view.innerHeight || 0;
  if (!viewHeight) return;
  const box = viewport.getBoundingClientRect();
  if (!box.height) return;
  const scroller = scrollParentOf(viewport);
  const docScroller = isDocumentScroller(scroller);
  const scrollerTop = docScroller ? 0 : Math.max(0, scroller.getBoundingClientRect().top + (scroller.clientTop || 0));
  const scrolled = docScroller ? (view.scrollY || 0) : scroller.scrollTop;
  const footerTop = fixedFooterTop(viewport, box, viewHeight);
  const pagedInScroller = [...scroller.querySelectorAll('.is-list-paged')].filter((el) => el.getClientRects().length).length;
  let available;
  if (pagedInScroller <= 1) {
    available = footerTop - (box.top + scrolled) - LIST_FIT_MARGIN;
    const overflow = scroller.scrollHeight - scroller.clientHeight;
    if (overflow > 0) available = Math.min(available, box.height - overflow);
  } else {
    available = footerTop - scrollerTop - LIST_FIT_MARGIN;
  }
  available = Math.floor(available);
  if (available >= rowsHeight) return;
  viewport.style.setProperty('--list-pager-offset', `${Math.max(0, viewHeight - available)}px`);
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
    viewport.style.removeProperty('--list-pager-min-h');
    viewport.style.removeProperty('--list-pager-offset');
    return false;
  }
  const firstApply = !viewport.classList.contains('is-list-paged');
  viewport.classList.add('is-list-paged');
  const rowsHeight = measureRows(viewport, items, rows);
  fitToViewport(viewport, rowsHeight);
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
    doc._listPagerWatchFooters?.();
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
  const rescan = () => {
    view.clearTimeout(resizeTimer);
    resizeTimer = view.setTimeout(() => scanListPagination(doc.body), 150);
  };
  view.addEventListener?.('resize', rescan);
  view.addEventListener?.('orientationchange', rescan);
  view.visualViewport?.addEventListener?.('resize', rescan);
  if (typeof view.ResizeObserver === 'function') {
    const footerObserver = new view.ResizeObserver(rescan);
    const watched = new WeakSet();
    const watchFooters = () => doc.querySelectorAll(FOOTER_SELECTOR).forEach((footer) => {
      if (watched.has(footer)) return;
      watched.add(footer);
      footerObserver.observe(footer);
    });
    watchFooters();
    doc._listPagerWatchFooters = watchFooters;
  }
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
