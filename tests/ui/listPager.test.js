// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';

globalThis.window.__SUPERAPP_LIST_PAGER_MANUAL__ = true;
const pager = await import('../../components/list-pager.js');
const { applyListPagination, goToListPage, installListPagination, paginateRange, pagerPageNumbers, resetListPagination, LIST_PAGE_SIZE } = pager;

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

function mountList(count, { key = 'fin-extrato', context = '2026-12' } = {}) {
  document.body.innerHTML = `<section><ul class="fin-list" data-paginate="${key}" data-paginate-context="${context}" aria-label="Extrato diário">${
    Array.from({ length: count }, (_, i) => `<li class="fin-entry" data-n="${i + 1}">Item ${i + 1}</li>`).join('')
  }</ul><footer data-total="${count}">Total</footer></section>`;
  return document.querySelector('[data-paginate]');
}

const visible = (list) => [...list.children].filter((li) => !li.hasAttribute('data-pager-hidden')).map((li) => Number(li.dataset.n));

beforeEach(() => {
  resetListPagination();
  document.body.innerHTML = '';
});

describe('paginação compartilhada de listas', () => {
  it('usa 10 itens por página e calcula o intervalo', () => {
    expect(LIST_PAGE_SIZE).toBe(10);
    expect(paginateRange(34, 4)).toEqual({ page: 4, totalPages: 4, totalItems: 34, start: 30, end: 34 });
    expect(paginateRange(34, 99).page).toBe(4);
    expect(paginateRange(0, 3)).toMatchObject({ page: 1, totalPages: 1, start: 0, end: 0 });
    expect(pagerPageNumbers(6, 12)).toEqual([1, null, 5, 6, 7, null, 12]);
  });

  it('não mostra controles em listas com até 10 itens', () => {
    const list = mountList(10);
    expect(applyListPagination(list)).toBeNull();
    expect(visible(list)).toHaveLength(10);
    expect(document.querySelector('.list-pager')).toBeNull();
    expect(list.classList.contains('is-list-paged')).toBe(false);
  });

  it('mostra só a página atual e mantém todos os itens no DOM para os totais', () => {
    const list = mountList(23);
    applyListPagination(list);
    expect(visible(list)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(list.children).toHaveLength(23);
    expect(list.classList.contains('is-list-paged')).toBe(true);
    const nav = list.nextElementSibling;
    expect(nav.matches('div.list-pager[role="navigation"]')).toBe(true);
    expect(nav.getAttribute('aria-label')).toBe('Páginas de Extrato diário');
    expect(nav.querySelector('.list-pager__range').textContent).toBe('1–10 de 23');
    expect(nav.querySelector('.list-pager__prev').disabled).toBe(true);
    expect(nav.querySelector('[aria-current="page"]').textContent).toBe('1');
  });

  it('navega pelos botões e chega à última página parcial', () => {
    const list = mountList(23);
    applyListPagination(list);
    list.nextElementSibling.querySelector('.list-pager__next').click();
    expect(visible(list)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    list.nextElementSibling.querySelector('[data-list-page="3"]').click();
    expect(visible(list)).toEqual([21, 22, 23]);
    const nav = list.nextElementSibling;
    expect(nav.querySelector('.list-pager__next').disabled).toBe(true);
    expect(nav.querySelector('.list-pager__range').textContent).toBe('21–23 de 23');
  });

  it('mantém a página ao rerenderizar e volta à página 1 quando o contexto muda', () => {
    let list = mountList(25);
    applyListPagination(list);
    goToListPage(list, 2);
    list = mountList(25);
    applyListPagination(list);
    expect(visible(list)[0]).toBe(11);
    list = mountList(25, { context: '2026-11' });
    applyListPagination(list);
    expect(visible(list)[0]).toBe(1);
  });

  it('volta à página 1 ao retornar de um mês curto, sem controles', () => {
    let list = mountList(25);
    applyListPagination(list);
    goToListPage(list, 3);
    list = mountList(4, { context: '2026-11' });
    applyListPagination(list);
    list = mountList(25);
    applyListPagination(list);
    expect(visible(list)[0]).toBe(1);
  });

  it('resetListPage volta a lista indicada para a página 1', () => {
    let list = mountList(25, { key: 'lc-pendentes', context: 'todos' });
    applyListPagination(list);
    goToListPage(list, 2);
    window.SuperAppListPager.resetListPage('lc-pendentes');
    list = mountList(25, { key: 'lc-pendentes', context: 'todos' });
    applyListPagination(list);
    expect(visible(list)[0]).toBe(1);
  });

  it('ajusta a página quando itens são removidos', () => {
    let list = mountList(25);
    applyListPagination(list);
    goToListPage(list, 3);
    list = mountList(15);
    applyListPagination(list);
    expect(visible(list)).toEqual([11, 12, 13, 14, 15]);
  });

  it('pagina tabelas usando o contêiner indicado para a rolagem', () => {
    document.body.innerHTML = `<div class="sim-table-wrap" data-paginate-viewport><table><tbody data-paginate="sim-historico">${
      Array.from({ length: 12 }, (_, i) => `<tr data-n="${i + 1}"><td>${i + 1}</td></tr>`).join('')
    }</tbody></table></div>`;
    const body = document.querySelector('tbody');
    applyListPagination(body);
    expect(visible(body)).toHaveLength(10);
    const wrap = document.querySelector('.sim-table-wrap');
    expect(wrap.classList.contains('is-list-paged')).toBe(true);
    expect(wrap.nextElementSibling.matches('div.list-pager[role="navigation"]')).toBe(true);
  });

  it('pagina automaticamente listas inseridas depois da instalação', async () => {
    installListPagination(document);
    expect(document.getElementById('list-pager-styles')).not.toBeNull();
    const list = mountList(14, { key: 'lc-pendentes', context: 'todos' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(visible(list)).toHaveLength(10);
    expect(list.nextElementSibling.matches('div.list-pager[role="navigation"]')).toBe(true);
    list.insertAdjacentHTML('beforeend', '<li data-n="15">Item 15</li>');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(list.nextElementSibling.querySelector('.list-pager__range').textContent).toBe('1–10 de 15');
  });

  it('controles têm área de toque de 44px e escondem itens mesmo com display flex', () => {
    installListPagination(document);
    const css = document.getElementById('list-pager-styles').textContent;
    expect(css).toMatch(/min-height: 44px/);
    expect(css).toMatch(/\[data-pager-hidden\] \{ display: none !important; \}/);
    expect(css).toMatch(/overscroll-behavior: contain/);
  });
});

describe('listas do app usam o componente compartilhado', () => {
  const html = read('../../index.html');

  it('index carrega o componente como módulo externo, sem script inline novo', () => {
    expect(html).toContain('<script type="module" src="/components/list-pager.js"></script>');
  });

  it('listas do financeiro e da lista de compras são paginadas e reiniciam por mês ou filtro', () => {
    for (const key of ['fin-fixas-pendentes', 'fin-fixas-pagas', 'fin-extrato', 'fin-receitas']) {
      expect(html).toContain(`data-paginate="${key}" data-paginate-context="\${escapeHtml(mesAno)}"`);
    }
    expect(html).toContain('data-paginate="fin-poupanca"');
    expect(html).toContain('data-paginate="lc-pendentes" data-paginate-context="${escapeHtml(filtro)}"');
    expect(html).toContain('data-paginate="lc-marcados" data-paginate-context="${escapeHtml(filtro)}"');
    expect(html).toContain("window.SuperAppListPager?.resetListPage('lc-pendentes', 'lc-marcados');");
  });

  it('totais do extrato continuam vindo do resumo do mês inteiro', () => {
    expect(html).toContain('<span class="fin-footer__label">Total gastos</span><span class="fin-footer__value is-neg">${money(variadasVal)}</span>');
  });

  it('saúde e financeiro marcam suas listas longas', () => {
    expect(read('../../features/saude/index.js')).toContain('data-paginate="saude-timeline"');
    expect(read('../../features/saude/index.js')).toContain('data-paginate="saude-dietas"');
    expect(read('../../features/saude/service/consumoAguaHistory.js')).toContain('data-paginate="saude-agua-historico"');
    expect(read('../../features/financeiro/alertasUi.js')).toContain('data-paginate="fin-alertas"');
    expect(read('../../features/financeiro/simuladorUi.js')).toContain('data-paginate="sim-historico"');
  });

  it('servidor publica o componente na pasta pública components', () => {
    expect(read('../../server.js')).toMatch(/PUBLIC_DIRS = \[[^\]]*'components'/);
  });
});
