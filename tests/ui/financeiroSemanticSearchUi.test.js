// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { applyFinanceSearch, mountFinanceSearch, renderFinanceSearchHtml } from '../../features/financeiro/semanticSearchUi.js';

const money = (value) => `R$ ${Number(value || 0).toFixed(2).replace('.', ',')}`;

const fixas = [
  { id: 1, descricao: 'Aluguel', valor: 1500, status: 'pendente' },
  { id: 2, descricao: 'Internet', valor: 120, status: 'pago' },
  { id: 3, descricao: 'Supermercado BH', valor: 300, status: 'pendente' },
  { id: 4, descricao: 'Carone', valor: 200, status: 'pago' },
  { id: 5, descricao: 'Netflix', valor: 40, status: 'pendente' },
];
const extrato = [
  { id: 11, descricao: 'Extrabom', valor: 250.3, categoria: null },
  { id: 12, descricao: 'Posto Shell', valor: 180 },
  { id: 13, descricao: 'Supermercado Perim', valor: 90 },
  { id: 14, descricao: 'Farmácia', valor: 45 },
  { id: 15, descricao: '<img src=x onerror=alert(1)>', valor: 1 },
];

const row = (r) => `<li class="fin-entry" data-finance-row-id="${r.id}"><div class="fin-entry__main"><span class="fin-entry__title">${r.descricao.replace(/</g, '&lt;')}</span><span class="fin-entry__meta"></span></div></li>`;

function mount(scope) {
  const root = document.createElement('div');
  if (scope === 'fixas') {
    const pend = fixas.filter((r) => r.status !== 'pago');
    const pagas = fixas.filter((r) => r.status === 'pago');
    root.innerHTML = `${renderFinanceSearchHtml('fixas')}
      <div class="list-split"><button id="fin-fixas-tab-pendentes"><span class="list-split__count">${pend.length}</span></button><button id="fin-fixas-tab-pagas"><span class="list-split__count">${pagas.length}</span></button>
      <section id="fin-fixas-panel-pendentes"><p class="fin-section-label">Pendentes · ${pend.length}</p><ul class="fin-list" data-paginate="fin-fixas-pendentes">${pend.map(row).join('')}</ul></section>
      <section id="fin-fixas-panel-pagas"><p class="fin-section-label">Pagas · ${pagas.length}</p><ul class="fin-list" data-paginate="fin-fixas-pagas">${pagas.map(row).join('')}</ul></section></div>`;
  } else {
    root.innerHTML = `${renderFinanceSearchHtml('extrato')}<ul class="fin-list" data-paginate="fin-extrato">${extrato.map(row).join('')}</ul>`;
  }
  document.body.replaceChildren(root);
  const deps = { rowsFor: (s) => (s === 'fixas' ? fixas : extrato), money };
  mountFinanceSearch(root, deps);
  return { root, deps };
}

const type = (root, scope, value) => {
  const input = root.querySelector(`[data-fin-search-input="${scope}"]`);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return input;
};
const visibleIds = (root, selector) => [...root.querySelectorAll(`${selector} .fin-entry`)]
  .filter((node) => !node.hidden)
  .map((node) => node.getAttribute('data-finance-row-id'));

beforeEach(() => { document.body.replaceChildren(); });

describe('busca nas despesas fixas', () => {
  it('filtra pendentes e pagas, mostra próximas e soma o total filtrado', () => {
    const { root } = mount('fixas');
    type(root, 'fixas', 'supermercado');
    expect(visibleIds(root, 'ul[data-paginate="fin-fixas-pendentes"]')).toEqual(['3']);
    expect(visibleIds(root, 'ul[data-paginate="fin-fixas-pagas"]')).toEqual(['4']);
    expect(root.querySelector('[data-finance-row-id="4"] .fin-search-near')).not.toBeNull();
    expect(root.querySelector('[data-finance-row-id="3"] .fin-search-near')).toBeNull();
    const summary = root.querySelector('[data-fin-search-summary="fixas"]');
    expect(summary.hidden).toBe(false);
    expect(summary.textContent).toBe('2 encontradas • R$ 500,00 (1 exata, 1 próxima)');
    expect(root.querySelector('#fin-fixas-tab-pendentes .list-split__count').textContent).toBe('1');
    expect(root.querySelector('#fin-fixas-tab-pagas .list-split__count').textContent).toBe('1');
  });

  it('mantém o mesmo campo e o foco ao digitar', () => {
    const { root } = mount('fixas');
    const input = root.querySelector('[data-fin-search-input="fixas"]');
    input.focus();
    type(root, 'fixas', 'caro');
    expect(root.querySelector('[data-fin-search-input="fixas"]')).toBe(input);
    expect(document.activeElement).toBe(input);
  });

  it('limpa a busca pelo botão × e restaura a lista e os contadores', () => {
    const { root } = mount('fixas');
    type(root, 'fixas', 'netflix');
    const clear = root.querySelector('[data-fin-search-clear="fixas"]');
    expect(clear.hidden).toBe(false);
    clear.click();
    expect(root.querySelector('[data-fin-search-input="fixas"]').value).toBe('');
    expect(visibleIds(root, 'ul[data-paginate="fin-fixas-pendentes"]')).toEqual(['1', '3', '5']);
    expect(visibleIds(root, 'ul[data-paginate="fin-fixas-pagas"]')).toEqual(['2', '4']);
    expect(root.querySelector('[data-fin-search-summary="fixas"]').hidden).toBe(true);
    expect(root.querySelector('#fin-fixas-tab-pendentes .list-split__count').textContent).toBe('3');
    expect(root.querySelector('.fin-search-near')).toBeNull();
  });

  it('mostra estado vazio amigável quando nada bate', () => {
    const { root } = mount('fixas');
    type(root, 'fixas', 'viagem');
    const empty = root.querySelector('ul[data-paginate="fin-fixas-pendentes"] [data-fin-search-empty]');
    expect(empty?.textContent).toBe('Nenhuma despesa fixa encontrada para “viagem”.');
    expect(root.querySelector('[data-fin-search-summary="fixas"]').textContent).toBe('Nenhum resultado para esta busca');
  });

  it('reaplica a busca guardada depois de uma nova renderização', () => {
    const { root, deps } = mount('fixas');
    type(root, 'fixas', 'aluguel');
    const html = root.innerHTML;
    root.innerHTML = html;
    mountFinanceSearch(root, deps);
    expect(root.querySelector('[data-fin-search-input="fixas"]').value).toBe('aluguel');
    expect(visibleIds(root, 'ul[data-paginate="fin-fixas-pendentes"]')).toEqual(['1']);
  });

  it('reaplica o filtro depois de um patch de status', () => {
    const { root, deps } = mount('fixas');
    type(root, 'fixas', 'netflix');
    const pend = root.querySelector('ul[data-paginate="fin-fixas-pendentes"]');
    pend.insertAdjacentHTML('beforeend', row({ id: 6, descricao: 'Condomínio' }));
    fixas.push({ id: 6, descricao: 'Condomínio', valor: 500, status: 'pendente' });
    applyFinanceSearch(root, deps);
    expect(visibleIds(root, 'ul[data-paginate="fin-fixas-pendentes"]')).toEqual(['5']);
    fixas.pop();
  });
});

describe('busca no extrato diário', () => {
  it('traz exatas e próximas e mostra quantidade e soma filtrada', () => {
    const { root } = mount('extrato');
    type(root, 'extrato', 'supermercados');
    expect(visibleIds(root, 'ul[data-paginate="fin-extrato"]')).toEqual(['13', '11']);
    expect(root.querySelector('[data-finance-row-id="11"] .fin-search-near')?.textContent).toBe('próxima');
    expect(root.querySelector('[data-fin-search-summary="extrato"]').textContent).toBe('2 lançamentos • R$ 340,30 (1 exata, 1 próxima)');
  });

  it('tolera erro de digitação', () => {
    const { root } = mount('extrato');
    type(root, 'extrato', 'farnacia');
    expect(visibleIds(root, 'ul[data-paginate="fin-extrato"]')).toEqual(['14']);
  });

  it('limpa com Escape e volta à ordem original', () => {
    const { root } = mount('extrato');
    type(root, 'extrato', 'mercado');
    const input = root.querySelector('[data-fin-search-input="extrato"]');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(input.value).toBe('');
    expect(visibleIds(root, 'ul[data-paginate="fin-extrato"]')).toEqual(['11', '12', '13', '14', '15']);
  });

  it('não interpreta HTML digitado na busca', () => {
    const { root } = mount('extrato');
    type(root, 'extrato', '<b>zzz</b>');
    expect(root.querySelector('[data-fin-search-empty] b')).toBeNull();
    expect(root.querySelector('img')).toBeNull();
  });

  it('o HTML do campo não tem handlers inline', () => {
    expect(renderFinanceSearchHtml('extrato')).not.toMatch(/\son[a-z]+=/i);
    expect(renderFinanceSearchHtml('fixas')).toContain('type="search"');
  });
});

describe('busca sem menu suspenso de sugestões', () => {
  it.each(['fixas', 'extrato'])('não renderiza dropdown nem seta ao focar ou digitar em %s; filtra só os cards da aba', (scope) => {
    const { root } = mount(scope);
    const input = root.querySelector(`[data-fin-search-input="${scope}"]`);
    input.focus();
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    type(root, scope, 'supermercado');
    expect(root.querySelector('[data-fin-search-suggestions], [data-fin-search-toggle], [role="listbox"], .fin-search__suggestions')).toBeNull();
    expect(root.querySelectorAll('[data-fin-search] ul, [data-fin-search] [role="option"]')).toHaveLength(0);
    const lists = scope === 'fixas'
      ? ['ul[data-paginate="fin-fixas-pendentes"]', 'ul[data-paginate="fin-fixas-pagas"]']
      : ['ul[data-paginate="fin-extrato"]'];
    const visible = lists.flatMap((selector) => visibleIds(root, selector));
    expect(visible.length).toBeGreaterThan(0);
    expect(root.querySelector(`[data-fin-search-summary="${scope}"]`).hidden).toBe(false);
  });
});
