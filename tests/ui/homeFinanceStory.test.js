// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const echartsMock = vi.hoisted(() => {
  const instances = [];
  return {
    instances,
    init: vi.fn((el) => {
      const chart = { el, setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn(), isDisposed: () => false };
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

const narrativa = {
  mes_ano: '2026-12', mes_anterior: '2026-11', hoje: '2026-12-18', dia_atual: 18, dias_no_mes: 31, parcial: true,
  totais: { receitas: 7000, fixas: 2450, variadas: 610, despesas: 3060, anterior: { receitas: 0, fixas: 2000, variadas: 500, variadas_ate_mesmo_dia: 200, despesas: 2500 } },
  ritmo: {
    dias: Array.from({ length: 31 }, (_, i) => i + 1), atual_diario: [],
    atual_acumulado: Array.from({ length: 31 }, (_, i) => (i < 18 ? Math.round(i * 33.9) : null)),
    anterior_acumulado: Array.from({ length: 30 }, (_, i) => i * 10),
    projecao_acumulado: Array.from({ length: 31 }, (_, i) => (i < 17 ? null : Math.round(576 + (i - 17) * 30))),
  },
  comparativo: { delta_variadas_ate_hoje: 410, delta_pct: 205, ritmo: 'acima' },
  projecao: { media_diaria: 33.89, fechamento: 1050.56, anterior_total: 500, delta_vs_anterior_total: 550.56 },
  picos: [{ dia: 10, valor: 460, descricao: 'Show' }],
  maiores_saidas: [{ descricao: 'Show', dia: 10, valor: 400 }, { descricao: 'Mercado', dia: 3, valor: 100 }],
  fixas: { total_quantidade: 3, total_valor: 2450, pagas_quantidade: 1, pagas_valor: 2000, pendentes_quantidade: 2, pendentes_valor: 450, percentual_pago: 81.6 },
  fixas_pendentes: { quantidade: 2, valor: 450 },
  headline: 'Dezembro 205% acima de novembro até o dia 18',
  status: 'critico',
  annotations: [{ dia: 10, texto: 'Pico do mês' }],
};

function mockViewport(desktop) {
  window.matchMedia = vi.fn((q) => ({ matches: desktop && q.includes('1024'), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
}

const tick = () => new Promise((r) => setTimeout(r, 0));
async function esperar(cond, tentativas = 50) {
  for (let i = 0; i < tentativas && !cond(); i++) await tick();
}

describe('storytelling financeiro da home (desktop x mobile)', () => {
  let ctx;
  let calls;
  beforeEach(() => {
    document.body.innerHTML = '<section id="homeFinanceSummary" hidden></section>';
    document.body.className = 'view-apps';
    echartsMock.instances.length = 0;
    calls = [];
    const money = (v) => 'R$ ' + Number(v || 0).toFixed(2);
    ctx = {
      ...appsMethods,
      apps: [{ id: 'financeiro' }],
      getMesAnoAtual: () => '2026-12',
      formatMoneyBr: money,
      readApiJsonOrThrow: async (res) => { if (!res.ok) throw new Error('falhou'); return res.data; },
    };
    globalThis.fetch = vi.fn(async (url, init) => {
      calls.push({ url: String(url), method: init?.method || 'GET' });
      if (init?.method === 'POST') return { ok: true, data: { ok: true } };
      if (String(url).startsWith('/api/financeiro-narrativa')) return { ok: true, json: async () => narrativa, data: narrativa };
      if (String(url).includes('secao=data')) return { ok: true, data: { mes_ano: '2026-12', dashboard: { receitas: 7000, despesas_fixas: 2450, despesas_variadas: 550 } } };
      return { ok: true, data: { mes_ano: '2026-12', poupanca: { total: 9000 } } };
    });
  });

  it('no desktop (>= 1024px) busca a narrativa e monta .home-fin-story abaixo do banner', async () => {
    mockViewport(true);
    await ctx.refreshHomeFinanceSummary({ force: true });
    const host = document.getElementById('homeFinanceSummary');
    await esperar(() => host.querySelector('.home-fin-story'));
    const story = host.querySelector('.home-fin-story');
    expect(story).not.toBeNull();
    expect(host.querySelector('.home-fin-banner[data-home-fin-open]').nextElementSibling).toBe(story);
    expect(host.classList.contains('has-story')).toBe(true);
    expect(calls.some((c) => c.url === '/api/financeiro-narrativa?mes_ano=2026-12')).toBe(true);
    expect(story.querySelector('.home-fin-story__headline').textContent).toBe('Dezembro 205% acima de novembro até o dia 18');
    expect(story.querySelector('.home-fin-story__badge').textContent).toBe('Crítico');
    const cards = [...story.querySelectorAll('.home-fin-story__card')];
    expect(cards).toHaveLength(4);
    expect(cards.map((c) => c.querySelector('.home-fin-story__card-label').textContent)).toEqual([
      'Acumulado até hoje', 'Ritmo e projeção', 'Maior pico do mês', 'Fixas pendentes',
    ]);
    expect(cards[0].textContent).toContain('vs. R$ 200,00 em novembro');
    expect(cards[1].textContent).toContain('/dia');
    expect(cards[1].textContent).toContain('Projeção de fechamento');
    expect(cards[2].textContent).toContain('10/12 · Show');
    expect(cards[3].textContent).toContain('2 contas');
    expect(cards[3].textContent).toContain('1 de 3 fixas já pagas');
    expect(story.textContent).toContain('Maiores saídas PIX do mês');
    expect(story.querySelectorAll('.home-fin-story__saida')).toHaveLength(2);
    expect(story.querySelector('.home-fin-story__progress')).not.toBeNull();
    expect(story.textContent).toContain('2 pendentes · R$ 450,00');
    expect(story.textContent).not.toMatch(/categoria/i);
    expect(story.textContent).not.toMatch(/saldo/i);
    expect(story.querySelector('[data-story-ritmo]')).not.toBeNull();
    expect(story.querySelector('[data-story-cats]')).toBeNull();
    expect(echartsMock.instances.length).toBe(1);
    const opt = echartsMock.instances[0].setOption.mock.calls[0][0];
    expect(opt.tooltip.renderMode).toBe('richText');
    const atualSerie = opt.series.find((sr) => sr.name.startsWith('Dezembro'));
    expect(atualSerie.markLine.data).toEqual([{ xAxis: '18' }]);
    expect(atualSerie.markLine.label.rotate).toBe(0);
    expect(atualSerie.markPoint.data[0].coord[0]).toBe('18');
    expect(atualSerie.markPoint.data.map((pt) => pt.coord[0])).toContain('10');
    const proj = opt.series.find((sr) => sr.name === 'Projeção até o fim do mês');
    expect(proj).toBeTruthy();
    expect(proj.lineStyle.type).toEqual([3, 4]);
    expect(proj.data[16]).toBeNull();
    expect(proj.data[17]).toBe(576);
  });

  it('reaproveita a instância do gráfico e o painel quando o banner é repintado', async () => {
    mockViewport(true);
    await ctx.refreshHomeFinanceSummary({ force: true });
    const host = document.getElementById('homeFinanceSummary');
    await esperar(() => host.querySelector('.home-fin-story'));
    const story = host.querySelector('.home-fin-story');
    await ctx.refreshHomeFinanceSummary({ force: true });
    await esperar(() => echartsMock.instances[0].setOption.mock.calls.length > 1);
    expect(host.querySelector('.home-fin-story')).toBe(story);
    expect(host.querySelector('.home-fin-banner[data-home-fin-open]')).not.toBeNull();
    expect(echartsMock.init).toHaveBeenCalledTimes(1);
  });

  it('no mobile (< 1024px) não baixa a narrativa nem renderiza o painel; banner igual ao atual', async () => {
    mockViewport(false);
    await ctx.refreshHomeFinanceSummary({ force: true });
    for (let i = 0; i < 10; i++) await tick();
    const host = document.getElementById('homeFinanceSummary');
    expect(host.querySelector('.home-fin-story')).toBeNull();
    expect(host.classList.contains('has-story')).toBe(false);
    expect(calls.some((c) => c.url.startsWith('/api/financeiro-narrativa'))).toBe(false);
    expect(calls.filter((c) => c.method === 'GET').map((c) => c.url)).toEqual([
      '/api/financeiro?mes_ano=2026-12&secao=data',
      '/api/financeiro?mes_ano=2026-12&secao=poupanca&limit=1',
    ]);
    const itens = [...host.querySelectorAll('.home-fin-banner__item')].map((li) => li.textContent);
    expect(itens).toEqual(['Receita do mêsR$ 7000.00', 'Despesas fixasR$ 2450.00', 'Gastos PIX / débitoR$ 550.00', 'Poupança acumuladaR$ 9000.00']);
  });

  it('sem matchMedia (ambiente sem suporte) mantém só o banner', async () => {
    delete window.matchMedia;
    await ctx.refreshHomeFinanceSummary({ force: true });
    for (let i = 0; i < 10; i++) await tick();
    expect(document.querySelector('.home-fin-story')).toBeNull();
    expect(calls.some((c) => c.url.startsWith('/api/financeiro-narrativa'))).toBe(false);
  });

  it('tem 3 botões de camada e troca manchete, selo, cards, lista e gráfico na mesma instância, sem novo request', async () => {
    mockViewport(true);
    const comCamadas = {
      ...narrativa,
      camada_padrao: 'pix_debito',
      camadas: {
        pix_debito: { id: 'pix_debito', tipo_grafico: 'linha', headline: narrativa.headline, status: 'critico', lista_titulo: 'Maiores saídas PIX do mês', maiores: narrativa.maiores_saidas,
          cards: [
            { label: 'Acumulado até hoje', value: 'R$ 610,00', context: 'vs. R$ 200,00 em novembro', pill: '+205%', tone: 'acima' },
            { label: 'Ritmo e projeção', value: 'R$ 33,89/dia', context: 'Projeção de fechamento', pill: '', tone: '' },
            { label: 'Maior pico do mês', value: 'R$ 460,00', context: '10/12 · Show', pill: '', tone: '' },
            { label: 'Fixas pendentes', value: '2 contas · R$ 450,00', context: '1 de 3 fixas já pagas', pill: '', tone: 'pendente' },
          ] },
        fixas: { id: 'fixas', tipo_grafico: 'linha', headline: 'Fixas de dezembro 22,5% acima de novembro', status: 'atencao', lista_titulo: 'Maiores despesas fixas do mês',
          ritmo: { dias: narrativa.ritmo.dias, atual_acumulado: narrativa.ritmo.dias.map((d) => (d <= 18 ? (d < 5 ? 2000 : 2450) : null)), anterior_acumulado: narrativa.ritmo.dias.map((d) => (d < 3 ? 0 : 2000)), projecao_acumulado: narrativa.ritmo.dias.map(() => null) },
          maiores: [{ descricao: 'Aluguel', valor: 2000, status: 'paga' }, { descricao: 'Luz', valor: 450, status: 'pendente' }],
          cards: [
            { label: 'Total de fixas do mês', value: 'R$ 2.450,00', context: '3 contas', pill: '+22,5%', tone: 'acima' },
            { label: 'Pagas', value: 'R$ 2.000,00', context: '1 de 3', pill: '', tone: 'positivo' },
            { label: 'Pendentes', value: 'R$ 450,00', context: '2 contas em aberto', pill: '', tone: 'pendente' },
            { label: 'Maior fixa do mês', value: 'R$ 2.000,00', context: 'Aluguel · Paga', pill: '', tone: '' },
          ] },
        receitas: { id: 'receitas', tipo_grafico: 'linha', headline: 'Receitas de dezembro 40% acima de novembro até o dia 18', status: 'normal', lista_titulo: 'Maiores entradas do mês',
          ritmo: { dias: narrativa.ritmo.dias, atual_acumulado: narrativa.ritmo.atual_acumulado.map((v) => (v == null ? null : v * 10)), anterior_acumulado: narrativa.ritmo.anterior_acumulado.map((v) => v * 8), projecao_acumulado: narrativa.ritmo.dias.map(() => null) },
          maiores: [{ descricao: 'Salário', dia: 3, valor: 7000 }],
          cards: [
            { label: 'Receitas até hoje', value: 'R$ 7.000,00', context: 'vs. novembro', pill: '+40%', tone: 'positivo' },
            { label: 'Lançamentos de receita', value: '1', context: 'Maior entrada: Salário', pill: '', tone: '' },
            { label: 'Maior entrada do mês', value: 'R$ 7.000,00', context: '03/12 · Salário', pill: '', tone: '' },
            { label: 'Novembro no mês inteiro', value: 'R$ 5.000,00', context: 'Referência', pill: '', tone: '' },
          ] },
      },
    };
    const baseFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url, init) => {
      if (String(url).startsWith('/api/financeiro-narrativa')) { calls.push({ url: String(url), method: 'GET' }); return { ok: true, json: async () => comCamadas }; }
      return baseFetch(url, init);
    });
    await ctx.refreshHomeFinanceSummary({ force: true });
    const host = document.getElementById('homeFinanceSummary');
    await esperar(() => host.querySelector('.home-fin-story'));
    const story = host.querySelector('.home-fin-story');
    const tabs = [...story.querySelectorAll('[role="tablist"] [role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(['PIX / Débito', 'Despesas fixas', 'Receitas']);
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    const chart = echartsMock.instances[0];
    const requestsAntes = calls.filter((c) => c.url.startsWith('/api/financeiro-narrativa')).length;

    tabs[1].click();
    expect(story.dataset.camada).toBe('fixas');
    expect(story.querySelector('.home-fin-story__headline').textContent).toBe('Fixas de dezembro 22,5% acima de novembro');
    expect(story.querySelector('.home-fin-story__badge').textContent).toBe('Atenção');
    expect([...story.querySelectorAll('.home-fin-story__card-label')].map((e) => e.textContent)).toEqual(['Total de fixas do mês', 'Pagas', 'Pendentes', 'Maior fixa do mês']);
    expect(story.querySelector('[data-story-lista-titulo]').textContent).toBe('Maiores despesas fixas do mês');
    expect([...story.querySelectorAll('.home-fin-story__tag')].map((e) => e.textContent)).toEqual(['Paga', 'Pendente']);
    let ultima = chart.setOption.mock.calls.at(-1);
    expect(ultima[1]).toBeUndefined(); // merge: mesma estrutura de séries, transição fluida entre camadas
    expect(ultima[0].series.every((sr) => sr.type === 'line' && !sr.step)).toBe(true);
    const fixasAtual = ultima[0].series.find((sr) => sr.id === 'story-atual');
    expect(fixasAtual.lineStyle.color).toBe('#0284c7');
    expect(fixasAtual.data[17]).toBe(2450);
    expect(fixasAtual.markPoint.data[0].label.position).toBe('right');
    expect(ultima[0].series.find((sr) => sr.id === 'story-projecao').data.every((v) => v == null)).toBe(true);
    expect(ultima[0].grid).toEqual({ left: 6, right: 118, top: 40, bottom: 4, containLabel: true });
    expect(story.querySelectorAll('[role="tab"]').length).toBe(3);
    expect([...story.querySelectorAll('[role="tab"]')].map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);

    story.querySelector('[data-story-camada="receitas"]').click();
    expect(story.dataset.camada).toBe('receitas');
    expect(story.querySelector('.home-fin-story__headline').textContent).toContain('Receitas de dezembro 40% acima');
    expect(story.querySelector('.home-fin-story__badge').textContent).toBe('Normal');
    expect(story.querySelector('[data-story-lista-titulo]').textContent).toBe('Maiores entradas do mês');
    ultima = chart.setOption.mock.calls.at(-1);
    const serieReceita = ultima[0].series.find((sr) => sr.name.startsWith('Dezembro'));
    expect(serieReceita.lineStyle.color).toBe('#059669');
    expect(serieReceita.step).toBeUndefined();
    expect(serieReceita.smooth).toBe(0.2);
    expect(serieReceita.markPoint.data[0].label.position).toBe('right');
    expect(ultima[0].legend.data).not.toContain('Projeção até o fim do mês');
    expect(ultima[0].series.find((sr) => sr.id === 'story-projecao').data.every((v) => v == null)).toBe(true);
    expect(ultima[0].series.find((sr) => sr.id === 'story-anterior').lineStyle.color).toBe('#7c3aed');

    story.querySelector('[data-story-camada="pix_debito"]').click();
    expect(story.dataset.camada).toBe('pix_debito');
    expect(story.querySelector('[data-story-lista-titulo]').textContent).toBe('Maiores saídas PIX do mês');
    expect(calls.filter((c) => c.url.startsWith('/api/financeiro-narrativa')).length).toBe(requestsAntes);
    expect(echartsMock.init).toHaveBeenCalledTimes(1);
    expect(story.textContent).not.toMatch(/saldo|líquido|sobra/i);
  });

  it('os botões de camada continuam funcionando depois que o banner é repintado', async () => {
    mockViewport(true);
    const comCamadas = { ...narrativa, camadas: {
      pix_debito: { id: 'pix_debito', headline: narrativa.headline, status: 'critico', cards: [], maiores: [], lista_titulo: 'Maiores saídas PIX do mês' },
      fixas: { id: 'fixas', headline: 'Fixas', status: 'normal', cards: [], maiores: [], lista_titulo: 'Maiores despesas fixas do mês', ritmo: narrativa.ritmo },
      receitas: { id: 'receitas', headline: 'Receitas', status: 'normal', cards: [], maiores: [], lista_titulo: 'Maiores entradas do mês', ritmo: narrativa.ritmo },
    } };
    const baseFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url, init) => String(url).startsWith('/api/financeiro-narrativa') ? { ok: true, json: async () => comCamadas } : baseFetch(url, init));
    await ctx.refreshHomeFinanceSummary({ force: true });
    const host = document.getElementById('homeFinanceSummary');
    await esperar(() => host.querySelector('.home-fin-story'));
    let story = host.querySelector('.home-fin-story');
    story.querySelector('[data-story-camada="fixas"]').click();
    expect(story.dataset.camada).toBe('fixas');
    // Repintura com HTML diferente força a troca do nó do painel.
    story.dataset.rendered = 'antigo';
    await ctx.refreshHomeFinanceSummary({ force: true });
    await esperar(() => host.querySelector('.home-fin-story') !== story || host.querySelector('.home-fin-story').dataset.rendered !== 'antigo');
    story = host.querySelector('.home-fin-story');
    story.querySelector('[data-story-camada="pix_debito"]').click();
    expect(story.dataset.camada).toBe('pix_debito');
    story.querySelector('[data-story-camada="receitas"]').click();
    expect(story.dataset.camada).toBe('receitas');
  });
});
