import { describe, expect, it } from 'vitest';
import { diasNoMes, mesAnoAnterior, montarNarrativaMes } from '../../lib/financeiro/narrativaMes.js';

const gasto = (dia, valor, descricao = 'Gasto', mes = '2026-12') => ({
  descricao, valor, tipo: 'despesa', categoria: 'Outros', data_lancamento: mes + '-' + String(dia).padStart(2, '0'),
});

const base = {
  mesAno: '2026-12',
  hojeIso: '2026-12-18',
  financasAtual: [
    { descricao: 'Salário', valor: 7000, tipo: 'receita', categoria: 'Salário', data_lancamento: '2026-12-05' },
    gasto(3, 100, 'Mercado'),
    gasto(10, 400, 'Show'),
    gasto(10, 60, 'Estacionamento'),
    gasto(15, 50, 'Uber'),
    gasto(25, 999, 'Futuro'), // depois de hoje: não entra no acumulado exibido
  ],
  financasAnterior: [
    gasto(2, 80, 'Feira', '2026-11'),
    gasto(10, 100, 'Cinema', '2026-11'),
    gasto(18, 20, 'Ônibus', '2026-11'),
    gasto(28, 300, 'Presente', '2026-11'),
  ],
  fixasAtual: [
    { descricao: 'Aluguel', valor: 2000, status: 'pago' },
    { descricao: 'Luz', valor: 300, status: 'pendente' },
    { descricao: 'Internet', valor: 150, status: 'pendente' },
  ],
  fixasAnterior: [{ descricao: 'Aluguel', valor: 2000, status: 'pago' }],
};

function semSaldo(obj, caminho = '') {
  for (const [k, v] of Object.entries(obj || {})) {
    expect(k.toLowerCase(), caminho + k).not.toMatch(/saldo|liquido|sobra/);
    if (v && typeof v === 'object' && !Array.isArray(v)) semSaldo(v, caminho + k + '.');
  }
}

describe('narrativaMes (função pura)', () => {
  it('calcula mês anterior e dias do mês, inclusive virada de ano e fevereiro', () => {
    expect(mesAnoAnterior('2026-01')).toBe('2025-12');
    expect(mesAnoAnterior('2026-12')).toBe('2026-11');
    expect(diasNoMes('2028-02')).toBe(29);
    expect(diasNoMes('2026-02')).toBe(28);
  });

  it('monta o acumulado diário até hoje e compara com o mesmo dia do mês anterior', () => {
    const n = montarNarrativaMes(base);
    expect(n.mes_anterior).toBe('2026-11');
    expect(n.dia_atual).toBe(18);
    expect(n.dias_no_mes).toBe(31);
    expect(n.parcial).toBe(true);
    expect(n.ritmo.atual_acumulado[2]).toBe(100);
    expect(n.ritmo.atual_acumulado[9]).toBe(560);
    expect(n.ritmo.atual_acumulado[17]).toBe(610);
    expect(n.ritmo.atual_acumulado[18]).toBeNull();
    expect(n.totais.anterior.variadas_ate_mesmo_dia).toBe(200);
    expect(n.comparativo).toEqual({ delta_variadas_ate_hoje: 410, delta_pct: 205, ritmo: 'acima' });
    expect(n.status).toBe('critico');
  });

  it('projeta o fechamento pelo ritmo médio e desenha a projeção de hoje até o fim do mês', () => {
    const n = montarNarrativaMes(base);
    expect(n.projecao.media_diaria).toBe(33.89);
    expect(n.projecao.fechamento).toBe(1050.56);
    expect(n.projecao.anterior_total).toBe(500);
    const proj = n.ritmo.projecao_acumulado;
    expect(proj).toHaveLength(31);
    expect(proj[16]).toBeNull();
    expect(proj[17]).toBe(610);
    expect(proj[30]).toBe(1050.56);
    expect(proj[24]).toBeGreaterThan(proj[17]);
  });

  it('usa manchete curta de uma linha só com o ritmo, sem saldo', () => {
    const n = montarNarrativaMes(base);
    expect(n.headline).toBe('Dezembro 205% acima de novembro até o dia 18');
    expect(montarNarrativaMes({ ...base, financasAnterior: [gasto(3, 100, 'x', '2026-11'), gasto(10, 460, 'y', '2026-11'), gasto(15, 50, 'z', '2026-11')] }).headline)
      .toBe('Dezembro no mesmo ritmo de novembro até o dia 18');
    expect(n.headline).not.toMatch(/saldo|sobra|líquido|categoria/i);
  });

  it('destaca o maior pico até hoje com a descrição do principal gasto do dia', () => {
    const n = montarNarrativaMes(base);
    expect(n.picos[0]).toEqual({ dia: 10, valor: 460, descricao: 'Show' });
    expect(n.picos.map((p) => p.dia)).not.toContain(25);
  });

  it('lista as maiores saídas PIX individuais (top 5) com descrição, dia e valor, sem categorias', () => {
    const n = montarNarrativaMes({
      ...base,
      financasAtual: [gasto(1, 10, 'A'), gasto(2, 90, 'B'), gasto(3, 50, 'C'), gasto(4, 70, 'D'), gasto(5, 30, 'E'), gasto(6, 20, 'F'), gasto(26, 500, 'Futuro')],
    });
    expect(n).not.toHaveProperty('categorias');
    expect(n.maiores_saidas.map((s) => s.descricao)).toEqual(['B', 'D', 'C', 'E', 'F']);
    expect(n.maiores_saidas[0]).toEqual({ descricao: 'B', dia: 2, valor: 90 });
  });

  it('resume as fixas do mês em pagas x pendentes', () => {
    const n = montarNarrativaMes(base);
    expect(n.fixas).toEqual({
      total_quantidade: 3, total_valor: 2450,
      pagas_quantidade: 1, pagas_valor: 2000,
      pendentes_quantidade: 2, pendentes_valor: 450,
      percentual_pago: 81.6,
    });
    expect(n.fixas_pendentes).toEqual({ quantidade: 2, valor: 450 });
  });

  it('nunca expõe saldo/líquido no contrato', () => {
    semSaldo(montarNarrativaMes(base));
  });

  it('mês fechado usa todos os dias e não projeta; mês sem dados tem manchete neutra', () => {
    const fechado = montarNarrativaMes({ ...base, mesAno: '2026-11', hojeIso: '2026-12-18', financasAtual: base.financasAnterior, financasAnterior: [] });
    expect(fechado.dia_atual).toBe(30);
    expect(fechado.parcial).toBe(false);
    expect(fechado.ritmo.atual_acumulado[29]).toBe(500);
    expect(fechado.ritmo.projecao_acumulado.every((v) => v === null)).toBe(true);
    expect(fechado.projecao.fechamento).toBe(500);
    expect(fechado.headline).toBe('Novembro: sem gastos PIX/débito em outubro para comparar');
    const vazio = montarNarrativaMes({ mesAno: '2026-12', hojeIso: '2026-12-18' });
    expect(vazio.status).toBe('normal');
    expect(vazio.headline).toBe('Dezembro ainda sem lançamentos');
    expect(vazio.maiores_saidas).toEqual([]);
  });

  it('ritmo abaixo do mês anterior fica normal', () => {
    const n = montarNarrativaMes({ ...base, financasAtual: [gasto(3, 50, 'Mercado')], fixasAtual: [] });
    expect(n.comparativo.ritmo).toBe('abaixo');
    expect(n.status).toBe('normal');
    expect(n.headline).toBe('Dezembro 75% abaixo de novembro até o dia 18');
  });

  it('rejeita mes_ano inválido', () => {
    expect(() => montarNarrativaMes({ mesAno: '2026-13' })).toThrow();
  });

  it('entrega as 3 camadas (pix/débito, fixas e receitas) no mesmo payload', () => {
    const n = montarNarrativaMes(base);
    expect(n.camada_padrao).toBe('pix_debito');
    expect(Object.keys(n.camadas).sort()).toEqual(['fixas', 'pix_debito', 'receitas']);
    expect(n.camadas.pix_debito.headline).toBe(n.headline);
    expect(n.camadas.pix_debito.cards).toHaveLength(4);
    const fx = n.camadas.fixas;
    expect(fx.tipo_grafico).toBe('linha');
    expect(fx.ritmo.dias).toHaveLength(31);
    expect(fx.ritmo.atual_acumulado[17]).toBe(2450);
    expect(fx.ritmo.atual_acumulado[18]).toBeNull();
    expect(fx.ritmo.anterior_acumulado[29]).toBe(2000);
    // Fixa sem data de registro cai no dia 1.
    const semData = montarNarrativaMes({ ...base, fixasAtual: [{ descricao: 'Sem data', valor: 90, status: 'pago' }] });
    expect(semData.camadas.fixas.ritmo.atual_acumulado[0]).toBe(90);
    expect(fx.barras.categorias).toEqual(['Total do mês', 'Pagas', 'Pendentes']);
    expect(fx.barras.atual).toHaveLength(3);
    expect(fx.cards).toHaveLength(4);
    expect(fx.maiores.every((m) => ['paga', 'pendente'].includes(m.status))).toBe(true);
    const rc = n.camadas.receitas;
    expect(rc.ritmo.projecao_acumulado.every((v) => v === null)).toBe(true);
    expect(rc.cards).toHaveLength(4);
    for (const c of Object.values(n.camadas)) expect(JSON.stringify(c)).not.toMatch(/saldo|l[ií]quido|sobra/i);
  });

  it('receitas acima do mês anterior não viram status crítico', () => {
    const n = montarNarrativaMes({
      ...base,
      financasAtual: [...base.financasAtual, { descricao: 'Bônus', tipo: 'receita', valor: 9000, data_lancamento: '2026-12-05' }],
      financasAnterior: [...base.financasAnterior, { descricao: 'Salário', tipo: 'receita', valor: 3000, data_lancamento: '2026-11-05' }],
    });
    expect(n.camadas.receitas.comparativo.ritmo).toBe('acima');
    expect(n.camadas.receitas.status).toBe('normal');
  });
});
