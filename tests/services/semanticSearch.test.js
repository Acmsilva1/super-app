import { describe, expect, it } from 'vitest';
import { normalizeText, scoreText, searchRows, singularize } from '../../features/financeiro/semanticSearch.js';

const rows = (names) => names.map((descricao, i) => ({ id: i + 1, descricao, valor: 10 + i }));
const names = (result) => result.results.map((item) => item.row.descricao);
const levelOf = (result, name) => result.results.find((item) => item.row.descricao === name)?.level;

const base = rows([
  'Supermercado BH', 'Carone', 'Extrabom Praia da Costa', 'Perim Center', 'Assaí Atacadista', 'Atacadão',
  'Hortifruti', 'Farmácia Santa Lúcia', 'Drogasil', 'Financiamento carro', 'Posto Ipiranga', 'Internet fibra',
  'Netflix', 'Spotify', 'Aluguel', 'Conta de luz EDP', 'Escola dos filhos', 'iFood', 'Padaria Pão Quente',
  'Boleto odonto', 'Mercado pago', 'Academia',
]);

describe('busca semântica: normalização', () => {
  it('ignora maiúsculas, acentos e pontuação', () => {
    expect(normalizeText('Farmácia SÃO-José!')).toBe('farmacia sao jose');
  });

  it('faz singular simples em pt-BR', () => {
    expect(singularize('supermercados')).toBe('supermercado');
    expect(singularize('farmacias')).toBe('farmacia');
    expect(singularize('boletos')).toBe('boleto');
    expect(singularize('parcelas')).toBe('parcela');
    expect(singularize('lanches')).toBe('lanche');
    expect(singularize('remedios')).toBe('remedio');
    expect(singularize('mes')).toBe('mes');
  });
});

describe('busca semântica: correspondências exatas', () => {
  it('acha pelo nome ignorando acento e caixa', () => {
    const r = searchRows(base, 'FARMACIA');
    expect(names(r)[0]).toBe('Farmácia Santa Lúcia');
    expect(levelOf(r, 'Farmácia Santa Lúcia')).toBe('exact');
  });

  it('plural e singular se equivalem', () => {
    expect(names(searchRows(base, 'supermercados'))[0]).toBe('Supermercado BH');
    expect(names(searchRows(base, 'boleto'))[0]).toBe('Boleto odonto');
    expect(names(searchRows(base, 'boletos'))[0]).toBe('Boleto odonto');
  });

  it('prefixo enquanto digita', () => {
    const r = searchRows(base, 'super');
    expect(names(r)[0]).toBe('Supermercado BH');
    expect(levelOf(r, 'Supermercado BH')).toBe('exact');
  });

  it('busca vazia devolve tudo na ordem original e sem filtro ativo', () => {
    const r = searchRows(base, '   ');
    expect(r.active).toBe(false);
    expect(names(r)).toEqual(base.map((row) => row.descricao));
  });
});

describe('busca semântica: erro de digitação', () => {
  it.each([
    ['supermecado', 'Supermercado BH'],
    ['farnacia', 'Farmácia Santa Lúcia'],
    ['finaciamento', 'Financiamento carro'],
    ['interent', 'Internet fibra'],
  ])('"%s" encontra "%s" como próxima', (query, expected) => {
    const r = searchRows(base, query);
    expect(names(r)).toContain(expected);
    expect(names(r)[0]).toBe(expected);
  });

  it('não tolera erro em palavras curtas', () => {
    const r = searchRows(rows(['Luz', 'Gás']), 'sol');
    expect(names(r)).not.toContain('Luz');
  });

  it('não confunde palavras conhecidas parecidas (carnê x Carone)', () => {
    const r = searchRows(base, 'carnê');
    expect(names(r)).not.toContain('Carone');
    expect(names(r)).toContain('Boleto odonto');
  });
});

describe('busca semântica: sinônimos e grupos', () => {
  it('supermercado traz as redes do ES/BR como próximas', () => {
    const r = searchRows(base, 'supermercado');
    for (const name of ['Carone', 'Extrabom Praia da Costa', 'Perim Center', 'Assaí Atacadista', 'Atacadão', 'Hortifruti']) {
      expect(names(r)).toContain(name);
      expect(levelOf(r, name)).toBe('near');
    }
    expect(names(r)).not.toContain('Netflix');
    expect(names(r)).not.toContain('Mercado pago');
  });

  it('funciona no sentido inverso: Carone traz outros supermercados depois dele', () => {
    const r = searchRows(base, 'carone');
    expect(names(r)[0]).toBe('Carone');
    expect(levelOf(r, 'Carone')).toBe('exact');
    expect(names(r)).toContain('Extrabom Praia da Costa');
    expect(levelOf(r, 'Supermercado BH')).toBe('near');
  });

  it('farmácia traz drogarias e saúde', () => {
    const r = searchRows(base, 'farmacia');
    expect(names(r)).toContain('Drogasil');
    expect(levelOf(r, 'Drogasil')).toBe('near');
  });

  it('carro traz posto de combustível', () => {
    const r = searchRows(base, 'carro');
    expect(names(r)[0]).toBe('Financiamento carro');
    expect(names(r)).toContain('Posto Ipiranga');
    expect(names(r)).not.toContain('Carone');
  });

  it('contas da casa traz luz, internet e aluguel', () => {
    const r = searchRows(base, 'contas da casa');
    for (const name of ['Aluguel', 'Conta de luz EDP', 'Internet fibra']) expect(names(r)).toContain(name);
    expect(names(r)).not.toContain('Carone');
  });

  it('assinaturas traz streaming', () => {
    const r = searchRows(base, 'assinatura');
    expect(names(r)).toEqual(expect.arrayContaining(['Netflix', 'Spotify']));
    expect(names(r)).not.toContain('Aluguel');
  });
});

describe('busca semântica: ordenação e totais', () => {
  it('coloca exatas antes das próximas', () => {
    const r = searchRows(base, 'supermercado');
    const levels = r.results.map((item) => item.level);
    expect(levels.indexOf('near')).toBeGreaterThan(levels.lastIndexOf('exact'));
    expect(r.exactCount).toBe(1);
    expect(r.nearCount).toBe(r.results.length - 1);
  });

  it('soma os valores encontrados', () => {
    const r = searchRows([{ id: 1, descricao: 'Carone', valor: 100.5 }, { id: 2, descricao: 'Netflix', valor: 39.9 }], 'supermercado');
    expect(r.total).toBe(100.5);
  });

  it('usa categoria quando existir', () => {
    expect(scoreText('farmacia', 'Compra mensal farmacia')).not.toBeNull();
    const r = searchRows([{ id: 1, descricao: 'Compra', categoria: 'Farmácia', valor: 5 }], 'drogaria');
    expect(r.results).toHaveLength(1);
  });
});

describe('sugestões com os nomes da página atual', () => {
  const page = [
    { id: 1, descricao: 'Extrabom' },
    { id: 2, descricao: 'extrabom ' },
    { id: 3, descricao: 'EXTRABOM' },
    { id: 4, descricao: 'Carone' },
    { id: 5, descricao: 'Supermercado BH' },
    { id: 6, descricao: 'Aluguel' },
    { id: 7, descricao: 'Aluguel' },
    { id: 8, descricao: 'Netflix' },
    { id: 9, descricao: '   ' },
  ];

  it('deduplica ignorando caixa, acentos e espaços e conta as repetições', async () => {
    const { buildPageNameSuggestions } = await import('../../features/financeiro/semanticSearch.js');
    const s = buildPageNameSuggestions(page);
    expect(s.find((item) => item.label.toLowerCase() === 'extrabom')?.count).toBe(3);
    expect(s.filter((item) => item.label.toLowerCase() === 'extrabom')).toHaveLength(1);
    expect(s.find((item) => item.label === 'Aluguel')?.count).toBe(2);
    expect(s).toHaveLength(5);
  });

  it('sem texto, ordena por frequência e depois alfabeticamente', async () => {
    const { buildPageNameSuggestions } = await import('../../features/financeiro/semanticSearch.js');
    expect(buildPageNameSuggestions(page).map((item) => `${item.label}:${item.count}`))
      .toEqual(['Extrabom:3', 'Aluguel:2', 'Carone:1', 'Netflix:1', 'Supermercado BH:1']);
  });

  it('com texto, filtra pelos nomes da página, inclusive por sinônimo', async () => {
    const { buildPageNameSuggestions } = await import('../../features/financeiro/semanticSearch.js');
    const s = buildPageNameSuggestions(page, 'supermercado');
    expect(s[0]).toMatchObject({ label: 'Supermercado BH', level: 'exact' });
    expect(s.map((item) => item.label)).toEqual(expect.arrayContaining(['Carone', 'Extrabom']));
    expect(s.map((item) => item.label)).not.toContain('Netflix');
    expect(buildPageNameSuggestions(page, 'merc').map((item) => item.label)).toEqual(expect.arrayContaining(['Carone', 'Extrabom', 'Supermercado BH']));
    expect(buildPageNameSuggestions(page, 'alu').map((item) => item.label)).toEqual(['Aluguel']);
  });

  it('só sugere nomes que existem na página', async () => {
    const { buildPageNameSuggestions } = await import('../../features/financeiro/semanticSearch.js');
    expect(buildPageNameSuggestions([{ id: 1, descricao: 'Netflix' }], 'supermercado')).toEqual([]);
    expect(buildPageNameSuggestions([], '')).toEqual([]);
  });
});
