/**
 * GET /api/financeiro-narrativa?mes_ano=YYYY-MM
 * Narrativa determinística do mês para o painel de storytelling da home desktop.
 * Somente leitura (apenas SELECT). Sem "saldo do mês" na resposta.
 */
import { requireUser } from '../lib/auth.js';
import { json } from '../lib/http.js';
import { financeiroRepository } from '../lib/financeiro/repository.js';
import { periodOrFilter, rangeDiasMes } from '../lib/financeiro/domain.js';
import { buildFinanceiroMockResponse, isOfflineDev } from '../lib/financeiro/mock.js';
import { FINANCAS_LIST_COLUMNS, FIXAS_LIST_COLUMNS } from '../lib/financeiro/columns.js';
import { TABLE_DESPESAS_FIXAS, TABLE_FINANCAS, parseMesAno, rangeMes, getBrazilTodayIso } from '../features/financeiro/index.js';
import { isMesAnoValido, mesAnoAnterior, montarNarrativaMes } from '../lib/financeiro/narrativaMes.js';

async function lerMes(mesAno, context) {
  const { ano, mes } = parseMesAno(mesAno);
  const { start, end } = rangeMes(ano, mes);
  const { dayStart, dayEnd } = rangeDiasMes(ano, mes);
  const [financas, fixas] = await Promise.all([
    financeiroRepository(context).from(TABLE_FINANCAS).select(FINANCAS_LIST_COLUMNS)
      .or(periodOrFilter({ dayStart, dayEnd, start, end })),
    financeiroRepository(context).from(TABLE_DESPESAS_FIXAS).select(FIXAS_LIST_COLUMNS)
      .gte('created_at', start).lte('created_at', end),
  ]);
  if (financas.error) throw new Error(financas.error.message || 'Erro ao ler lançamentos');
  if (fixas.error) throw new Error(fixas.error.message || 'Erro ao ler despesas fixas');
  return { financas: financas.data || [], fixas: fixas.data || [] };
}

/**
 * Demonstração offline: o mock repete os mesmos lançamentos em todo mês, então o mês anterior
 * ganha valores levemente diferentes (determinístico, por dia) para o comparativo aparecer.
 */
// Gastos PIX/débito do mês anterior na demonstração: dias e valores próprios, ritmo ~15% abaixo
// do mês atual até o dia 18, para as duas curvas ficarem claramente separadas.
const GASTOS_DEMO_ANTERIOR = [
  { dia: 2, valor: 95.0, descricao: 'Farmácia', categoria: 'Saúde' },
  { dia: 4, valor: 38.9, descricao: 'Padaria', categoria: 'Alimentação' },
  { dia: 6, valor: 120.0, descricao: 'Restaurante', categoria: 'Alimentação' },
  { dia: 9, valor: 55.4, descricao: 'Combustível', categoria: 'Transporte' },
  { dia: 11, valor: 210.0, descricao: 'Feira do mês', categoria: 'Alimentação' },
  { dia: 14, valor: 64.0, descricao: 'Streaming e lazer', categoria: 'Lazer' },
  { dia: 17, valor: 48.5, descricao: 'Aplicativo de transporte', categoria: 'Transporte' },
  { dia: 21, valor: 150.0, descricao: 'Compras diversas', categoria: 'Compras' },
  { dia: 26, valor: 82.3, descricao: 'Manutenção', categoria: 'Outros' },
];
const FATOR_DEMO_FIXAS_ANTERIOR = 0.9;
// Dias de registro das fixas do mês anterior na demonstração, diferentes do mês atual.
const DIAS_DEMO_FIXAS_ANTERIOR = { Aluguel: 3, 'Conta de luz': 5, Internet: 7, Condominio: 10, 'Seguro do carro': 12, 'Notebook parcelado': 15 };

function gastosDemoAnterior(mesAno, modelo) {
  const base = modelo[0] || {};
  return GASTOS_DEMO_ANTERIOR.map((g, i) => ({
    ...base,
    id: 'mock-gasto-ant-' + (i + 1),
    descricao: g.descricao,
    tipo: 'despesa',
    categoria: g.categoria,
    valor: g.valor,
    data_lancamento: mesAno + '-' + String(g.dia).padStart(2, '0'),
    created_at: mesAno + '-' + String(g.dia).padStart(2, '0') + 'T15:00:00.000Z',
  }));
}

function lerMesMock(mesAno, context, { anteriorDemo = false } = {}) {
  const data = buildFinanceiroMockResponse({ mes_ano: mesAno }, context).data || {};
  const t = data.tabelas || {};
  const gastos = anteriorDemo ? gastosDemoAnterior(mesAno, t.gastos_variados || []) : (t.gastos_variados || []);
  // Receitas do mês anterior na demonstração: valores diferentes e uma entrada extra no fim do mês.
  const receitas = anteriorDemo
    ? [
        ...(t.receitas || []).map((row) => ({ ...row, valor: Math.round((Number(row?.valor) || 0) * (String(row?.descricao || '') === 'Salário' ? 0.96 : 0.6) * 100) / 100 })),
        { ...(t.receitas || [])[0], id: 'mock-rec-ant-extra', descricao: 'Reembolso', categoria: 'Outro', valor: 380, data_lancamento: mesAno + '-25', created_at: mesAno + '-25T15:00:00.000Z' },
      ]
    : (t.receitas || []);
  // Fixas do mês anterior na demonstração: valores um pouco menores e todas pagas no fechamento.
  const fixas = anteriorDemo
    ? (t.despesas_fixas || []).map((row) => {
        const dia = DIAS_DEMO_FIXAS_ANTERIOR[String(row?.descricao || '')];
        const data = dia ? { created_at: mesAno + '-' + String(dia).padStart(2, '0') + 'T12:00:00.000Z' } : {};
        return { ...row, ...data, status: 'pago', valor: Math.round((Number(row?.valor) || 0) * FATOR_DEMO_FIXAS_ANTERIOR * 100) / 100 };
      })
    : (t.despesas_fixas || []);
  return {
    financas: [...receitas, ...gastos],
    fixas,
  };
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return json(res, 405, { error: 'Method Not Allowed' });
    }
    const auth = await requireUser(req, { appId: 'financeiro' });
    if (!auth.ok) return json(res, auth.status, auth.data);
    const context = { userId: auth.user.id, isAdmin: auth.isAdmin };

    const hojeIso = getBrazilTodayIso();
    const pedido = String(req.query?.mes_ano || '').trim();
    if (pedido && !isMesAnoValido(pedido)) return json(res, 400, { error: 'mes_ano invalido' });
    const mesAno = pedido || hojeIso.slice(0, 7);
    const anterior = mesAnoAnterior(mesAno);

    const ler = isOfflineDev() ? async (m) => lerMesMock(m, context, { anteriorDemo: m === anterior }) : (m) => lerMes(m, context);
    const [atual, ant] = await Promise.all([ler(mesAno), ler(anterior)]);

    const narrativa = montarNarrativaMes({
      mesAno,
      hojeIso,
      financasAtual: atual.financas,
      financasAnterior: ant.financas,
      fixasAtual: atual.fixas,
      fixasAnterior: ant.fixas,
    });
    return json(res, 200, narrativa);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno na narrativa financeira';
    return json(res, 500, { error: message });
  }
}
