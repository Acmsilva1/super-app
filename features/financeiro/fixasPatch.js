/**
 * Atualização parcial da tela de despesas fixas: move só a linha alterada
 * entre as listas e ajusta contadores e totais. Não reescreve o resto da tela.
 */
import { fixaSide, fixasSummary, renderFixaRow, renderFixasEmpty, splitFixas } from './fixasView.js';

const sameId = (a, b) => String(a) === String(b);

const rowElements = (list) => [...list.children].filter((child) => child.hasAttribute('data-finance-row-id'));

const setText = (node, text) => {
  if (node && node.textContent !== text) node.textContent = text;
};

/**
 * Devolve true quando a tela foi atualizada. Devolve false quando a tela não é a
 * de despesas fixas ou a linha não está nela; nesse caso quem chamou re-renderiza tudo.
 * deps: { escapeHtml, money, parsePendenciaMesDescricao }
 */
export function patchFixaRowInDom(root, rows, id, deps) {
  if (!root || !Array.isArray(rows)) return false;
  const lists = {
    pendentes: root.querySelector('ul[data-paginate="fin-fixas-pendentes"]'),
    pagas: root.querySelector('ul[data-paginate="fin-fixas-pagas"]'),
  };
  const row = rows.find((item) => sameId(item.id, id));
  if (!lists.pendentes || !lists.pagas || !row) return false;
  const current = [...root.querySelectorAll('[data-finance-row-id]')]
    .find((item) => sameId(item.getAttribute('data-finance-row-id'), id));
  if (!current) return false;

  const split = splitFixas(rows);
  const side = fixaSide(row);
  const target = lists[side];
  const position = split[side].findIndex((item) => sameId(item.id, id));
  if (position < 0) return false;

  current.remove();
  [...target.children].filter((child) => child.classList.contains('fin-empty')).forEach((child) => child.remove());
  const anchor = rowElements(target)[position] || null;
  const html = renderFixaRow(row, deps);
  if (anchor) anchor.insertAdjacentHTML('beforebegin', html);
  else target.insertAdjacentHTML('beforeend', html);

  for (const key of ['pendentes', 'pagas']) {
    const list = lists[key];
    if (!rowElements(list).length && !list.querySelector('.fin-empty')) {
      list.insertAdjacentHTML('beforeend', renderFixasEmpty(key, deps));
    }
  }

  const summary = fixasSummary(rows, deps.money);
  setText(root.querySelector('#fin-fixas-tab-pendentes .list-split__count'), String(summary.pendentesCount));
  setText(root.querySelector('#fin-fixas-tab-pagas .list-split__count'), String(summary.pagasCount));
  setText(root.querySelector('#fin-fixas-panel-pendentes .fin-section-label'), `Pendentes · ${summary.pendentesCount}`);
  setText(root.querySelector('#fin-fixas-panel-pagas .fin-section-label'), `Pagas · ${summary.pagasCount}`);
  setText(root.querySelector('.fin-footer__tags .fin-tag--pos'), summary.pagoLabel);
  setText(root.querySelector('.fin-footer__tags .fin-tag--neg'), summary.pendenteLabel);
  return true;
}
