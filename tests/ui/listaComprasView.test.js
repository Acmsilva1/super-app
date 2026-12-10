// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  categoriaSlug, defaultCategorias, effectiveCategorias, filterRows, groupRows, isComprado, partitionRows,
  qtyTag, renderItemRow, renderListaScreen, sortRows,
} from '../../features/lista_compras/view.js';

const rows = () => [
  { id: 3, item: 'Detergente', categoria: 'Limpeza', posicao: 3, comprado: false },
  { id: 1, item: 'Arroz', categoria: 'Essencial', posicao: 1, comprado: true, quantidade: 2, unidade_medida: 'kg' },
  { id: 2, item: 'Banana', categoria: 'Feira', posicao: 2, comprado: 'f' },
  { id: 4, item: 'Sem categoria', posicao: 4 },
];

describe('lista de compras (funções puras)', () => {
  it('normaliza o campo comprado', () => {
    expect([true, 1, '1', 'true', 't', 'T'].every(isComprado)).toBe(true);
    expect([false, 0, '0', null, '', 'false', 'f', undefined].some(isComprado)).toBe(false);
  });

  it('ordena por posição e id, filtra por categoria e separa pendentes de marcados', () => {
    expect(sortRows([{ id: 2 }, { id: 1, posicao: 5 }, { id: 3, posicao: 1 }]).map((r) => r.id)).toEqual([3, 1, 2]);
    expect(filterRows(rows(), 'Feira').map((r) => r.id)).toEqual([2]);
    expect(filterRows(rows(), 'todos')).toHaveLength(4);
    const parts = partitionRows(rows());
    expect(parts.pendentes.map((r) => r.id)).toEqual([2, 3, 4]);
    expect(parts.marcados.map((r) => r.id)).toEqual([1]);
  });

  it('agrupa pela ordem das categorias e deixa o resto no fim', () => {
    expect(groupRows(rows(), ['Feira', 'Limpeza', 'Essencial']).map((r) => r.id)).toEqual([2, 3, 1, 4]);
    expect(groupRows(rows(), []).map((r) => r.id)).toEqual([3, 2, 1, 4]);
    expect(effectiveCategorias(null)).toEqual(defaultCategorias());
    expect(effectiveCategorias(['A'])).toEqual(['A']);
  });

  it('monta etiqueta de quantidade e slug de categoria', () => {
    expect(qtyTag({ quantidade: 2, unidade_medida: 'kg' })).toBe('x2 kg');
    expect(qtyTag({ quantidade: 3 })).toBe('x3');
    expect(qtyTag({ unidade_medida: 'cx' })).toBe('cx');
    expect(qtyTag({})).toBe('');
    expect(categoriaSlug(' Feira ')).toBe('feira');
    expect(categoriaSlug('Outra')).toBe('');
  });

  it('renderiza a linha do item com nome escapado e estado marcado', () => {
    const html = renderItemRow({ id: 7, item: 'Leite <i>', comprado: true, categoria: 'Gelados', posicao: 2 });
    expect(html).toContain('class="lc-item is-done" data-id="7" data-posicao="2"');
    expect(html).toContain('Leite &lt;i&gt;');
    expect(html).toContain('checked');
    expect(html).toContain('lc-item__meta lc-cat lc-cat--gelados');
  });

  it('renderiza a tela com filtros, listas e contadores do rodapé', () => {
    const html = renderListaScreen({ rows: rows(), categorias: [], filter: 'todos', doneOpen: true });
    expect(html).toContain('data-lista-filter="todos"');
    expect(html).toContain('data-lista-filter="Gelados"');
    expect(html).toContain('data-paginate="lc-pendentes"');
    expect(html).toContain('data-paginate="lc-marcados"');
    expect(html).toContain('1 item marcado');
    expect(html).toMatch(/Pendentes<\/span><span class="fin-footer__value">3</);
    const closed = renderListaScreen({ rows: rows(), filter: 'todos', doneOpen: false });
    expect(closed).not.toContain('data-paginate="lc-marcados"');
    expect(closed).toContain('aria-expanded="false"');
  });

  it('mostra mensagens de vazio conforme o caso e desabilita ações sem itens', () => {
    expect(renderListaScreen({ rows: [], filter: 'todos' })).toContain('Lista vazia.');
    expect(renderListaScreen({ rows: [], filter: 'todos' })).toContain('data-lista-action="delete-all" aria-label="Apagar todos" title="Apagar todos" disabled');
    expect(renderListaScreen({ rows: [{ id: 1, item: 'A', comprado: true }], filter: 'todos' })).toContain('Tudo marcado.');
    expect(renderListaScreen({ rows: [{ id: 1, item: 'A', categoria: 'Feira' }], filter: 'Limpeza' })).toContain('Nenhum item em Limpeza.');
  });
});
