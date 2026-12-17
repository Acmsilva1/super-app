// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appsMethods } from '../../features/app/apps.js';
import { mesAnoExtenso, resumoMensalFromData, resumoMensalRowsHtml } from '../../features/financeiro/resumoMensal.js';

const money = (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value || 0)).replace(/\u00a0/g, ' ');
const dados = { dashboard: { receitas: 28027.24, despesas_fixas: 14779.24, despesas_variadas: 3829.77 }, poupanca: { total: 9000 } };

describe('resumo mensal compartilhado', () => {
  it('calcula o saldo como receitas - fixas - PIX/débito e não soma a poupança', () => {
    const resumo = resumoMensalFromData(dados);
    expect(resumo).toMatchObject({ receitas: 28027.24, fixas: 14779.24, variadas: 3829.77, poupanca: 9000 });
    expect(money(resumo.saldo)).toBe('R$ 9.418,23');
  });

  it('tolera resposta vazia e valor inválido', () => {
    expect(resumoMensalFromData(undefined)).toEqual({ receitas: 0, fixas: 0, variadas: 0, poupanca: 0, saldo: 0 });
    expect(resumoMensalFromData({ dashboard: { receitas: 'x' } }).receitas).toBe(0);
  });

  it('pinta receita de verde, despesas de vermelho e saldo negativo de vermelho', () => {
    const positivo = resumoMensalRowsHtml(resumoMensalFromData(dados), money);
    expect(positivo).toMatch(/Receita do mês<\/span><span class="fin-kv__value is-pos">/);
    expect(positivo).toMatch(/Despesas fixas<\/span><span class="fin-kv__value is-neg">/);
    expect(positivo).toMatch(/Gastos PIX \/ débito<\/span><span class="fin-kv__value is-neg">/);
    expect(positivo).toMatch(/fin-kv fin-kv--total"><span class="fin-kv__label">Saldo do mês<\/span><span class="fin-kv__value is-pos">/);
    const negativo = resumoMensalRowsHtml(resumoMensalFromData({ dashboard: { receitas: 10, despesas_fixas: 30 } }), money);
    expect(negativo).toMatch(/Saldo do mês<\/span><span class="fin-kv__value is-neg">/);
  });

  it('mantém o HTML do resumo do hub do Financeiro igual ao anterior', () => {
    const esperado = '<li class="fin-kv"><span class="fin-kv__label">Receita do mês</span><span class="fin-kv__value is-pos">R$ 28.027,24</span></li>'
      + '<li class="fin-kv"><span class="fin-kv__label">Despesas fixas</span><span class="fin-kv__value is-neg">R$ 14.779,24</span></li>'
      + '<li class="fin-kv"><span class="fin-kv__label">Gastos PIX / débito</span><span class="fin-kv__value is-neg">R$ 3.829,77</span></li>'
      + '<li class="fin-kv"><span class="fin-kv__label">Poupança acumulada</span><span class="fin-kv__value">R$ 9.000,00</span></li>'
      + '<li class="fin-kv fin-kv--total"><span class="fin-kv__label">Saldo do mês</span><span class="fin-kv__value is-pos">R$ 9.418,23</span></li>';
    expect(resumoMensalRowsHtml(resumoMensalFromData(dados), money)).toBe(esperado);
  });

  it('escreve o mês por extenso', () => {
    expect(mesAnoExtenso('2026-12')).toBe('Dezembro/2026');
    expect(mesAnoExtenso('2027-03')).toBe('Março/2027');
    expect(mesAnoExtenso('lixo')).toBe('lixo');
  });
});

describe('card do resumo financeiro na tela inicial', () => {
  let ctx;
  let calls;
  const resposta = (data, ok = true) => Promise.resolve({ ok, data });

  beforeEach(() => {
    document.body.innerHTML = '<section id="homeFinanceSummary" hidden></section>';
    calls = [];
    ctx = {
      ...appsMethods,
      apps: [{ id: 'financeiro' }, { id: 'saude' }],
      getMesAnoAtual: () => '2026-12',
      formatMoneyBr: money,
      readApiJsonOrThrow: async (res) => {
        if (!res.ok) throw new Error('falhou');
        return res.data;
      },
    };
    globalThis.fetch = vi.fn((url, init) => {
      calls.push({ url: String(url), method: init?.method || 'GET' });
      if (init?.method === 'POST') return resposta({ ok: true });
      if (String(url).includes('secao=data')) return resposta({ mes_ano: '2026-12', dashboard: dados.dashboard });
      return resposta({ mes_ano: '2026-12', poupanca: dados.poupanca });
    });
  });

  it('não aparece nem busca nada para quem não tem o Financeiro', async () => {
    ctx.apps = [{ id: 'saude' }];
    const host = document.getElementById('homeFinanceSummary');
    host.innerHTML = '<p>valor antigo</p>';
    host.hidden = false;
    await ctx.refreshHomeFinanceSummary({ force: true });
    expect(host.hidden).toBe(true);
    expect(host.textContent).toBe('');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('mostra o mês atual no título e os mesmos números do Financeiro', async () => {
    await ctx.refreshHomeFinanceSummary({ force: true });
    const host = document.getElementById('homeFinanceSummary');
    expect(host.hidden).toBe(false);
    expect(host.querySelector('h3').textContent).toBe('Resumo financeiro · Dezembro/2026 (mês atual)');
    const texto = host.textContent.replace(/\s+/g, ' ');
    for (const valor of ['R$ 28.027,24', 'R$ 14.779,24', 'R$ 3.829,77', 'R$ 9.000,00', 'R$ 9.418,23']) expect(texto).toContain(valor);
    const banner = host.querySelector('.home-fin-banner[data-home-fin-open]');
    expect(banner).not.toBeNull();
    expect(texto).not.toContain('Abrir Financeiro');
    expect(host.querySelector('button')).toBeNull();
    const hero = banner.querySelector('.home-fin-banner__hero');
    expect(hero.textContent).toBe('R$ 9.418,23');
    expect(hero.classList.contains('is-pos')).toBe(true);
    const itens = [...banner.querySelectorAll('.home-fin-banner__item')].map((li) => li.textContent);
    expect(itens).toEqual(['Receita do mêsR$ 28.027,24', 'Despesas fixasR$ 14.779,24', 'Gastos PIX / débitoR$ 3.829,77', 'Poupança acumuladaR$ 9.000,00']);
    expect(calls.filter((c) => c.method === 'GET').map((c) => c.url)).toEqual([
      '/api/financeiro?mes_ano=2026-12&secao=data',
      '/api/financeiro?mes_ano=2026-12&secao=poupanca&limit=1',
    ]);
  });

  it('mostra erro com botão de nova tentativa e se recupera', async () => {
    let falhar = true;
    globalThis.fetch = vi.fn((url, init) => {
      if (init?.method === 'POST') return resposta({ ok: true });
      if (falhar) return resposta({}, false);
      return String(url).includes('secao=data') ? resposta({ dashboard: dados.dashboard }) : resposta({ poupanca: dados.poupanca });
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await ctx.refreshHomeFinanceSummary({ force: true });
    const host = document.getElementById('homeFinanceSummary');
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(host.querySelector('[data-home-fin-retry]')).not.toBeNull();
    falhar = false;
    await ctx.refreshHomeFinanceSummary({ force: true });
    expect(host.textContent).toContain('R$ 9.418,23');
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it('pinta o saldo negativo de vermelho no banner', async () => {
    globalThis.fetch = vi.fn((url, init) => {
      if (init?.method === 'POST') return resposta({ ok: true });
      return String(url).includes('secao=data') ? resposta({ dashboard: { receitas: 100, despesas_fixas: 250 } }) : resposta({ poupanca: { total: 0 } });
    });
    await ctx.refreshHomeFinanceSummary({ force: true });
    const hero = document.querySelector('.home-fin-banner__hero');
    expect(hero.textContent).toBe('-R$ 150,00');
    expect(hero.classList.contains('is-neg')).toBe(true);
  });

  it('avisa quando o mês ainda não tem lançamentos', async () => {
    globalThis.fetch = vi.fn((url, init) => {
      if (init?.method === 'POST') return resposta({ ok: true });
      return String(url).includes('secao=data') ? resposta({ dashboard: {} }) : resposta({ poupanca: { total: 0 } });
    });
    await ctx.refreshHomeFinanceSummary({ force: true });
    const host = document.getElementById('homeFinanceSummary');
    expect(host.textContent).toContain('Sem lançamentos neste mês ainda.');
    expect(host.querySelector('.home-fin-banner__hero').textContent).toBe('R$ 0,00');
  });

  it('não repete a busca dentro de 30 s, mas refaz quando o mês vira', async () => {
    await ctx.refreshHomeFinanceSummary({ force: true });
    const depois = globalThis.fetch.mock.calls.length;
    await ctx.refreshHomeFinanceSummary();
    expect(globalThis.fetch.mock.calls.length).toBe(depois);
    ctx.getMesAnoAtual = () => '2027-01';
    await ctx.refreshHomeFinanceSummary();
    expect(globalThis.fetch.mock.calls.length).toBeGreaterThan(depois);
    expect(document.querySelector('#homeFinanceSummary h3').textContent).toContain('Janeiro/2027');
  });
});
