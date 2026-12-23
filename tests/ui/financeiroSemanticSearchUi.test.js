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

const suggestionLabels = (root) => [...root.querySelectorAll('[data-fin-search-suggestion]')]
  .map((node) => node.getAttribute('data-fin-search-suggestion'));
const menuOf = (root, scope) => root.querySelector(`[data-fin-search-suggestions="${scope}"]`);
const focusInput = (root, scope) => {
  const input = root.querySelector(`[data-fin-search-input="${scope}"]`);
  input.focus();
  input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  return input;
};

describe('sugestões de nomes da página nas despesas fixas', () => {
  it('abre no foco com os nomes de pendentes e pagas', () => {
    const { root } = mount('fixas');
    expect(menuOf(root, 'fixas').hidden).toBe(true);
    focusInput(root, 'fixas');
    expect(menuOf(root, 'fixas').hidden).toBe(false);
    expect(suggestionLabels(root).sort()).toEqual(['Aluguel', 'Carone', 'Internet', 'Netflix', 'Supermercado BH']);
  });

  it('filtra as sugestões enquanto digita, inclusive por sinônimo', () => {
    const { root } = mount('fixas');
    type(root, 'fixas', 'supermercado');
    expect(suggestionLabels(root)[0]).toBe('Supermercado BH');
    expect(suggestionLabels(root)).toContain('Carone');
    expect(suggestionLabels(root)).not.toContain('Netflix');
  });

  it('clicar numa sugestão preenche o campo, filtra exatas + próximas, atualiza o total e fecha o menu', () => {
    const { root } = mount('fixas');
    const input = type(root, 'fixas', 'supermercado');
    const option = [...root.querySelectorAll('[data-fin-search-suggestion]')].find((node) => node.getAttribute('data-fin-search-suggestion') === 'Carone');
    option.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    option.click();
    expect(input.value).toBe('Carone');
    expect(menuOf(root, 'fixas').hidden).toBe(true);
    expect(visibleIds(root, 'ul[data-paginate="fin-fixas-pagas"]')).toEqual(['4']);
    expect(visibleIds(root, 'ul[data-paginate="fin-fixas-pendentes"]')).toEqual(['3']);
    expect(root.querySelector('[data-finance-row-id="3"] .fin-search-near')).not.toBeNull();
    expect(root.querySelector('[data-fin-search-summary="fixas"]').textContent).toBe('2 encontradas • R$ 500,00 (1 exata, 1 próxima)');
    expect(document.activeElement).toBe(input);
  });

  it('pointerdown na sugestão não tira o foco do campo', () => {
    const { root } = mount('fixas');
    focusInput(root, 'fixas');
    const option = root.querySelector('[data-fin-search-suggestion]');
    const event = new Event('pointerdown', { bubbles: true, cancelable: true });
    option.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('Escape fecha o menu sem apagar o texto; clique fora também fecha', () => {
    const { root } = mount('fixas');
    const input = type(root, 'fixas', 'alu');
    expect(menuOf(root, 'fixas').hidden).toBe(false);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(menuOf(root, 'fixas').hidden).toBe(true);
    expect(input.value).toBe('alu');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(menuOf(root, 'fixas').hidden).toBe(false);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(menuOf(root, 'fixas').hidden).toBe(true);
    expect(input.value).toBe('alu');
  });

  it('botão de seta abre e fecha o menu', () => {
    const { root } = mount('fixas');
    const toggle = root.querySelector('[data-fin-search-toggle="fixas"]');
    toggle.click();
    expect(menuOf(root, 'fixas').hidden).toBe(false);
    toggle.click();
    expect(menuOf(root, 'fixas').hidden).toBe(true);
  });

  it('depois de nova renderização, o menu aberto reflete os nomes atuais', () => {
    const { root, deps } = mount('fixas');
    focusInput(root, 'fixas');
    const html = root.innerHTML;
    root.innerHTML = html;
    const smaller = fixas.filter((r) => r.id !== 5);
    mountFinanceSearch(root, { ...deps, rowsFor: () => smaller });
    expect(menuOf(root, 'fixas').hidden).toBe(false);
    expect(suggestionLabels(root)).not.toContain('Netflix');
  });
});

describe('sugestões de nomes da página no extrato diário', () => {
  it('abre no foco e mostra os nomes do mês com contagem quando repetem', () => {
    extrato.push({ id: 16, descricao: 'Extrabom', valor: 10 });
    const { root } = mount('extrato');
    focusInput(root, 'extrato');
    const extrabom = [...root.querySelectorAll('[data-fin-search-suggestion]')].find((node) => node.getAttribute('data-fin-search-suggestion') === 'Extrabom');
    expect(extrabom.querySelector('.fin-search__suggestion-count')?.textContent).toBe('2x');
    extrato.pop();
  });

  it('escolher sugestão por sinônimo filtra o extrato e soma', () => {
    const { root } = mount('extrato');
    const input = type(root, 'extrato', 'supermercado');
    const option = [...root.querySelectorAll('[data-fin-search-suggestion]')].find((node) => node.getAttribute('data-fin-search-suggestion') === 'Extrabom');
    expect(option.querySelector('.fin-search-near')?.textContent).toBe('próxima');
    option.click();
    expect(input.value).toBe('Extrabom');
    expect(menuOf(root, 'extrato').hidden).toBe(true);
    expect(visibleIds(root, 'ul[data-paginate="fin-extrato"]').sort()).toEqual(['11', '13']);
    expect(root.querySelector('[data-fin-search-summary="extrato"]').textContent).toBe('2 lançamentos • R$ 340,30 (1 exata, 1 próxima)');
  });

  it('mostra nomes com HTML como texto, sem criar elementos', () => {
    const { root } = mount('extrato');
    focusInput(root, 'extrato');
    expect(suggestionLabels(root)).toContain('<img src=x onerror=alert(1)>');
    expect(menuOf(root, 'extrato').querySelector('img')).toBeNull();
    expect(renderFinanceSearchHtml('extrato')).not.toMatch(/\son[a-z]+=/i);
  });
});
