// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';

globalThis.window.__SUPERAPP_LIST_PAGER_MANUAL__ = true;
const pager = await import('../../components/list-pager.js');
const { applyListPagination, installListPagination, resetListPagination, LIST_VISIBLE_ROWS } = pager;

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const ROW = 40;

function mountList(count, { key = 'fin-extrato', context = '2026-12' } = {}) {
  document.body.innerHTML = `<section><ul class="fin-list" data-paginate="${key}" data-paginate-context="${context}" aria-label="Extrato diário">${
    Array.from({ length: count }, (_, i) => `<li class="fin-entry" data-n="${i + 1}">Item ${i + 1}</li>`).join('')
  }</ul><footer data-total="${count}">Total</footer></section>`;
  const list = document.querySelector('[data-paginate]');
  layout(list);
  return list;
}

function layout(viewport, rows = viewport.querySelectorAll('[data-n]')) {
  viewport.getBoundingClientRect = () => ({ top: 100 - viewport.scrollTop * 0, bottom: 100 + rows.length * ROW, height: rows.length * ROW });
  rows.forEach((row, i) => {
    row.getBoundingClientRect = () => ({ top: 100 + i * ROW - viewport.scrollTop, bottom: 100 + (i + 1) * ROW - viewport.scrollTop, height: ROW });
  });
}

beforeEach(() => {
  resetListPagination();
  document.body.innerHTML = '';
});

describe('rolagem compartilhada de listas', () => {
  it('limite de rolagem é de 10 linhas', () => {
    expect(LIST_VISIBLE_ROWS).toBe(10);
  });

  it('lista com até 10 itens não ganha altura fixa nem rolagem', () => {
    const list = mountList(10);
    expect(applyListPagination(list)).toBe(false);
    expect(list.classList.contains('is-list-paged')).toBe(false);
    expect(list.style.getPropertyValue('--list-pager-max-h')).toBe('');
  });

  it('lista longa renderiza todos os itens e limita a altura a 10 linhas', () => {
    const list = mountList(45);
    expect(applyListPagination(list)).toBe(true);
    expect(list.children).toHaveLength(45);
    expect(list.querySelectorAll('[data-pager-hidden]')).toHaveLength(0);
    expect(list.classList.contains('is-list-paged')).toBe(true);
    expect(list.style.getPropertyValue('--list-pager-max-h')).toBe(`${10 * ROW}px`);
  });

  it('não cria botões de página nem contador de intervalo', () => {
    const list = mountList(45);
    applyListPagination(list);
    expect(document.querySelector('.list-pager, [role="navigation"], button')).toBeNull();
    expect(document.body.textContent).not.toMatch(/de 45|Próxima|Anterior/);
  });

  it('volta a lista ao normal quando ela encolhe para 10 itens ou menos', () => {
    const list = mountList(12);
    applyListPagination(list);
    list.lastElementChild.remove();
    list.lastElementChild.remove();
    applyListPagination(list);
    expect(list.classList.contains('is-list-paged')).toBe(false);
  });

  it('mantém a posição ao rerenderizar no mesmo mês e volta ao topo quando o mês muda', () => {
    let list = mountList(30);
    applyListPagination(list);
    list.scrollTop = 160;
    list.dispatchEvent(new Event('scroll'));
    list = mountList(30);
    applyListPagination(list);
    expect(list.scrollTop).toBe(160);
    list = mountList(30, { context: '2026-11' });
    list.scrollTop = 80;
    applyListPagination(list);
    expect(list.scrollTop).toBe(0);
  });

  it('resetListPage volta a lista indicada ao topo', () => {
    let list = mountList(25, { key: 'lc-pendentes', context: 'todos' });
    applyListPagination(list);
    list.scrollTop = 120;
    list.dispatchEvent(new Event('scroll'));
    window.SuperAppListPager.resetListPage('lc-pendentes');
    list = mountList(25, { key: 'lc-pendentes', context: 'todos' });
    applyListPagination(list);
    expect(list.scrollTop).toBe(0);
  });

  it('em tabelas a rolagem fica no contêiner indicado', () => {
    document.body.innerHTML = `<div class="sim-table-wrap" data-paginate-viewport><table><tbody data-paginate="sim-historico">${
      Array.from({ length: 12 }, (_, i) => `<tr data-n="${i + 1}"><td>${i + 1}</td></tr>`).join('')
    }</tbody></table></div>`;
    const wrap = document.querySelector('.sim-table-wrap');
    layout(wrap);
    applyListPagination(document.querySelector('tbody'));
    expect(wrap.classList.contains('is-list-paged')).toBe(true);
    expect(document.querySelector('tbody').classList.contains('is-list-paged')).toBe(false);
  });

  it('aplica automaticamente em listas inseridas depois da instalação', async () => {
    installListPagination(document);
    const list = mountList(14, { key: 'lc-pendentes', context: 'todos' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(list.classList.contains('is-list-paged')).toBe(true);
    expect(list.children).toHaveLength(14);
  });

  it('o estilo usa rolagem interna com momentum e sem arrastar a página', () => {
    installListPagination(document);
    const css = document.getElementById('list-pager-styles').textContent;
    expect(css).toMatch(/overflow-y: auto/);
    expect(css).toMatch(/overscroll-behavior: contain/);
    expect(css).toMatch(/-webkit-overflow-scrolling: touch/);
    expect(css).toMatch(/max-height: var\(--list-pager-max-h, none\)/);
  });
});

describe('listas do app usam o componente compartilhado', () => {
  const html = read('../../index.html');

  it('index carrega o componente como módulo externo, sem script inline novo', () => {
    expect(html).toContain('<script type="module" src="/components/list-pager.js"></script>');
  });

  it('listas do financeiro e da lista de compras rolam e voltam ao topo por mês ou filtro', () => {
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
