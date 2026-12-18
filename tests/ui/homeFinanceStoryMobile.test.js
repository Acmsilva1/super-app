// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const echartsMock = vi.hoisted(() => {
  const instances = [];
  return {
    instances,
    init: vi.fn((el) => {
      const chart = { el, setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn(() => { chart.disposed = true; }), isDisposed: () => !!chart.disposed, disposed: false };
      el.setAttribute('_echarts_instance_', String(instances.length + 1));
      instances.push(chart);
      return chart;
    }),
    getInstanceByDom: vi.fn((el) => instances.find((c) => c.el === el && !c.disposed)),
    use: vi.fn(),
    graphic: { LinearGradient: class { constructor(...args) { this.args = args; } } },
  };
});
vi.mock('echarts/core', () => echartsMock);

import { appsMethods } from '../../features/app/apps.js';
import { closeHomeStoryMobile } from '../../features/financeiro/homeStoryMobile.js';

const dias = Array.from({ length: 31 }, (_, i) => i + 1);
const ritmoBase = {
  dias, atual_diario: [],
  atual_acumulado: dias.map((d, i) => (i < 18 ? Math.round(i * 33.9) : null)),
  anterior_acumulado: dias.map((d, i) => i * 10),
  projecao_acumulado: dias.map((d, i) => (i < 17 ? null : Math.round(576 + (i - 17) * 30))),
};
const narrativa = {
  mes_ano: '2026-12', mes_anterior: '2026-11', hoje: '2026-12-18', dia_atual: 18, dias_no_mes: 31, parcial: true,
  totais: { receitas: 7000, fixas: 2450, variadas: 610, despesas: 3060, anterior: { receitas: 0, fixas: 2000, variadas: 500, variadas_ate_mesmo_dia: 200, despesas: 2500 } },
  ritmo: ritmoBase,
  comparativo: { delta_variadas_ate_hoje: 410, delta_pct: 205, ritmo: 'acima' },
  projecao: { media_diaria: 33.89, fechamento: 1050.56, anterior_total: 500, delta_vs_anterior_total: 550.56 },
  picos: [{ dia: 10, valor: 460, descricao: 'Show' }],
  maiores_saidas: [{ descricao: 'Show', dia: 10, valor: 400 }, { descricao: 'Mercado', dia: 3, valor: 100 }],
  fixas: { total_quantidade: 3, total_valor: 2450, pagas_quantidade: 1, pagas_valor: 2000, pendentes_quantidade: 2, pendentes_valor: 450, percentual_pago: 81.6 },
  fixas_pendentes: { quantidade: 2, valor: 450 },
  headline: 'Dezembro 205% acima de novembro até o dia 18',
  status: 'critico',
  camada_padrao: 'pix_debito',
  camadas: {
    pix_debito: { id: 'pix_debito', tipo_grafico: 'linha', headline: 'Dezembro 205% acima de novembro até o dia 18', status: 'critico', lista_titulo: 'Maiores saídas PIX do mês',
      maiores: [{ descricao: 'Show', dia: 10, valor: 400 }, { descricao: 'Mercado', dia: 3, valor: 100 }],
      cards: [
        { label: 'Acumulado até hoje', value: 'R$ 610,00', context: 'vs. R$ 200,00 em novembro', pill: '+205%', tone: 'acima' },
        { label: 'Ritmo e projeção', value: 'R$ 33,89/dia', context: 'Projeção de fechamento', pill: '', tone: '' },
        { label: 'Maior pico do mês', value: 'R$ 460,00', context: '10/12 · Show', pill: '', tone: '' },
        { label: 'Fixas pendentes', value: '2 contas · R$ 450,00', context: '1 de 3 fixas já pagas', pill: '', tone: 'pendente' },
      ] },
    fixas: { id: 'fixas', tipo_grafico: 'linha', headline: 'Fixas de dezembro 22,5% acima de novembro', status: 'atencao', lista_titulo: 'Maiores despesas fixas do mês',
      ritmo: { dias, atual_acumulado: dias.map((d) => (d <= 18 ? (d < 5 ? 2000 : 2450) : null)), anterior_acumulado: dias.map((d) => (d < 3 ? 0 : 2000)), projecao_acumulado: dias.map(() => null) },
      maiores: [{ descricao: 'Aluguel', valor: 2000, status: 'paga' }, { descricao: 'Luz', valor: 450, status: 'pendente' }],
      cards: [
        { label: 'Total de fixas do mês', value: 'R$ 2.450,00', context: '3 contas', pill: '+22,5%', tone: 'acima' },
        { label: 'Pagas', value: 'R$ 2.000,00', context: '1 de 3', pill: '', tone: 'positivo' },
        { label: 'Pendentes', value: 'R$ 450,00', context: '2 contas em aberto', pill: '', tone: 'pendente' },
        { label: 'Maior fixa do mês', value: 'R$ 2.000,00', context: 'Aluguel · Paga', pill: '', tone: '' },
      ] },
    receitas: { id: 'receitas', tipo_grafico: 'linha', headline: 'Receitas de dezembro 40% acima de novembro até o dia 18', status: 'normal', lista_titulo: 'Maiores entradas do mês',
      ritmo: { dias, atual_acumulado: ritmoBase.atual_acumulado.map((v) => (v == null ? null : v * 10)), anterior_acumulado: ritmoBase.anterior_acumulado.map((v) => v * 8), projecao_acumulado: dias.map(() => null) },
      maiores: [{ descricao: 'Salário', dia: 3, valor: 7000 }],
      cards: [
        { label: 'Receitas até hoje', value: 'R$ 7.000,00', context: 'vs. novembro', pill: '+40%', tone: 'positivo' },
        { label: 'Lançamentos de receita', value: '1', context: 'Maior entrada: Salário', pill: '', tone: '' },
        { label: 'Maior entrada do mês', value: 'R$ 7.000,00', context: '03/12 · Salário', pill: '', tone: '' },
        { label: 'Novembro no mês inteiro', value: 'R$ 5.000,00', context: 'Referência', pill: '', tone: '' },
      ] },
  },
};

let desktop = false;
function mockViewport() {
  window.matchMedia = vi.fn((q) => ({ get matches() { return desktop && q.includes('1024'); }, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
}

const tick = () => new Promise((r) => setTimeout(r, 0));
async function esperar(cond, tentativas = 80) {
  for (let i = 0; i < tentativas && !cond(); i++) await tick();
}
const modal = () => document.querySelector('[data-home-story-modal]');
const narrativaCalls = (calls) => calls.filter((u) => u.startsWith('/api/financeiro-narrativa')).length;

describe('História do mês no mobile (< 1024px)', () => {
  afterEach(() => closeHomeStoryMobile());
  let ctx;
  let calls;
  let abriuFinanceiro;
  beforeEach(() => {
    desktop = false;
    document.body.innerHTML = '<section id="homeFinanceSummary" hidden></section>';
    document.body.className = 'view-apps';
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
    echartsMock.instances.length = 0;
    echartsMock.init.mockClear();
    calls = [];
    abriuFinanceiro = 0;
    mockViewport();
    ctx = {
      ...appsMethods,
      apps: [{ id: 'financeiro' }],
      getMesAnoAtual: () => '2026-12',
      formatMoneyBr: (v) => 'R$ ' + Number(v || 0).toFixed(2),
      readApiJsonOrThrow: async (res) => { if (!res.ok) throw new Error('falhou'); return res.data; },
      launchApp: () => { abriuFinanceiro++; },
    };
    // Mesmo comportamento do core.js: clique no banner abre o Financeiro.
    document.getElementById('homeFinanceSummary').addEventListener('click', (e) => {
      if (e.target.closest('.home-fin-banner[data-home-fin-open]')) ctx.launchApp('financeiro');
    });
    globalThis.fetch = vi.fn(async (url, init) => {
      calls.push(String(url));
      if (init?.method === 'POST') return { ok: true, data: { ok: true } };
      if (String(url).startsWith('/api/financeiro-narrativa')) return { ok: true, json: async () => narrativa, data: narrativa };
      if (String(url).includes('secao=data')) return { ok: true, data: { mes_ano: '2026-12', dashboard: { receitas: 7000, despesas_fixas: 2450, despesas_variadas: 550 } } };
      return { ok: true, data: { mes_ano: '2026-12', poupanca: { total: 9000 } } };
    });
  });

  async function abrir() {
    const btn = document.querySelector('[data-home-story-open]');
    btn.click();
    await esperar(() => modal()?.querySelector('.home-fin-story'));
    return modal();
  }

  it('mostra só o gatilho discreto no card, sem painel inline e sem baixar a narrativa antes do toque', async () => {
    await ctx.refreshHomeFinanceSummary({ force: true });
    for (let i = 0; i < 10; i++) await tick();
    const host = document.getElementById('homeFinanceSummary');
    const btn = host.querySelector('[data-home-story-open]');
    expect(btn).not.toBeNull();
    expect(btn.tagName).toBe('BUTTON');
    expect(btn.getAttribute('aria-label')).toBe('Abrir História do mês');
    expect(btn.closest('.home-fin-banner')).toBeNull();
    expect(host.querySelector('.home-fin-story')).toBeNull();
    expect(modal()).toBeNull();
    expect(narrativaCalls(calls)).toBe(0);
    expect(echartsMock.init).not.toHaveBeenCalled();
  });

  it('abre a folha em tela cheia com 1 fetch, 3 camadas, 4 cards, gráfico e lista; toque não abre o Financeiro', async () => {
    await ctx.refreshHomeFinanceSummary({ force: true });
    const m = await abrir();
    expect(m).not.toBeNull();
    expect(m.getAttribute('role')).toBe('dialog');
    expect(m.getAttribute('aria-modal')).toBe('true');
    expect(m.querySelector('.home-fin-story-modal__title').textContent).toBe('História do mês · dez/2026');
    expect(m.querySelector('[data-home-story-close]')).not.toBeNull();
    expect(abriuFinanceiro).toBe(0);
    expect(narrativaCalls(calls)).toBe(1);
    expect(document.documentElement.classList.contains('home-fin-story-mobile-open')).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');
    const story = m.querySelector('.home-fin-story');
    expect([...story.querySelectorAll('[role="tab"]')].map((b) => b.textContent)).toEqual(['PIX / Débito', 'Despesas fixas', 'Receitas']);
    expect(story.querySelectorAll('.home-fin-story__card')).toHaveLength(4);
    expect(story.querySelector('[data-story-ritmo] canvas, [data-story-ritmo]')).not.toBeNull();
    expect(story.querySelector('[data-story-lista-titulo]').textContent).toBe('Maiores saídas PIX do mês');
    expect(story.querySelectorAll('.home-fin-story__saida')).toHaveLength(2);
    expect(story.querySelector('.home-fin-story__progress')).not.toBeNull();
    expect(echartsMock.init).toHaveBeenCalledTimes(1);
    const opt = echartsMock.instances[0].setOption.mock.calls[0][0];
    expect(opt.tooltip.renderMode).toBe('richText');
    expect(opt.grid.right).toBeLessThan(20);
    expect(opt.series.filter((s) => s.endLabel).every((s) => s.endLabel.show === false)).toBe(true);
    const atual = opt.series.find((s) => s.id === 'story-atual');
    expect(atual.lineStyle.color).toBe('#2563eb');
    expect(atual.markLine.data).toEqual([{ xAxis: '18' }]);
    expect(opt.series.find((s) => s.id === 'story-anterior').lineStyle.color).toBe('#7c3aed');
    expect(opt.series.find((s) => s.id === 'story-projecao').lineStyle.type).toEqual([3, 4]);
    expect(m.textContent).not.toMatch(/saldo|l\u00edquido|sobra/i);
    expect(document.getElementById('homeFinanceSummary').textContent).not.toMatch(/saldo|l\u00edquido|sobra/i);
  });

  it('troca as 3 camadas em memória, sem novo request e na mesma instância do gráfico', async () => {
    await ctx.refreshHomeFinanceSummary({ force: true });
    const m = await abrir();
    const story = m.querySelector('.home-fin-story');
    const chart = echartsMock.instances[0];
    story.querySelector('[data-story-camada="fixas"]').click();
    expect(story.dataset.camada).toBe('fixas');
    expect(story.querySelector('.home-fin-story__headline').textContent).toBe('Fixas de dezembro 22,5% acima de novembro');
    expect(story.querySelector('[data-story-lista-titulo]').textContent).toBe('Maiores despesas fixas do mês');
    expect([...story.querySelectorAll('.home-fin-story__tag')].map((e) => e.textContent)).toEqual(['Paga', 'Pendente']);
    let opt = chart.setOption.mock.calls.at(-1)[0];
    expect(opt.series.find((s) => s.id === 'story-atual').lineStyle.color).toBe('#0284c7');
    expect(opt.grid.right).toBeLessThan(20);
    story.querySelector('[data-story-camada="receitas"]').click();
    expect(story.dataset.camada).toBe('receitas');
    expect(story.querySelector('[data-story-lista-titulo]').textContent).toBe('Maiores entradas do mês');
    opt = chart.setOption.mock.calls.at(-1)[0];
    expect(opt.series.find((s) => s.id === 'story-atual').lineStyle.color).toBe('#059669');
    expect([...story.querySelectorAll('[role="tab"]')].map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true']);
    story.querySelector('[data-story-camada="pix_debito"]').click();
    expect(story.dataset.camada).toBe('pix_debito');
    expect(narrativaCalls(calls)).toBe(1);
    expect(echartsMock.init).toHaveBeenCalledTimes(1);
    expect(abriuFinanceiro).toBe(0);
    expect(m.textContent).not.toMatch(/saldo|l\u00edquido|sobra/i);
  });

  it('fecha pelo × e pelo Escape, libera o scroll do fundo e descarta o gráfico', async () => {
    await ctx.refreshHomeFinanceSummary({ force: true });
    let m = await abrir();
    m.querySelector('[data-home-story-close]').click();
    expect(modal()).toBeNull();
    expect(document.documentElement.classList.contains('home-fin-story-mobile-open')).toBe(false);
    expect(document.body.style.overflow).toBe('');
    expect(echartsMock.instances[0].dispose).toHaveBeenCalled();

    m = await abrir();
    expect(m).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(modal()).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });

  it('o gatilho continua funcionando depois que o resumo da home é repintado', async () => {
    await ctx.refreshHomeFinanceSummary({ force: true });
    const antes = document.querySelector('[data-home-story-open]');
    await ctx.refreshHomeFinanceSummary({ force: true });
    const depois = document.querySelector('[data-home-story-open]');
    expect(depois).not.toBeNull();
    expect(depois).not.toBe(antes);
    expect(document.querySelectorAll('[data-home-story-open]')).toHaveLength(1);
    depois.click();
    await esperar(() => modal()?.querySelector('.home-fin-story'));
    expect(modal()).not.toBeNull();
    // Repintura com a folha aberta não fecha nem duplica a folha.
    await ctx.refreshHomeFinanceSummary({ force: true });
    expect(document.querySelectorAll('[data-home-story-modal]')).toHaveLength(1);
    modal().querySelector('[data-story-camada="fixas"]').click();
    expect(modal().querySelector('.home-fin-story').dataset.camada).toBe('fixas');
    document.querySelector('[data-home-story-open]').click();
    expect(document.querySelectorAll('[data-home-story-modal]')).toHaveLength(1);
  });

  it('no desktop (>= 1024px) o gatilho não abre folha e o painel inline continua', async () => {
    desktop = true;
    await ctx.refreshHomeFinanceSummary({ force: true });
    const host = document.getElementById('homeFinanceSummary');
    await esperar(() => host.querySelector('.home-fin-story'));
    expect(host.querySelector('.home-fin-story')).not.toBeNull();
    host.querySelector('[data-home-story-open]').click();
    for (let i = 0; i < 10; i++) await tick();
    expect(modal()).toBeNull();
  });
});
