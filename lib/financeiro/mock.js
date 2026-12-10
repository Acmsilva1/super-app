/** Financeiro, dados de demonstração para OFFLINE_DEV (não toca no banco). */
import { TIPO_REGISTRO_DESPESA_FIXA, TIPO_REGISTRO_GASTO_VARIADO, TIPO_REGISTRO_POUPANCA, TIPO_REGISTRO_RECEITA, parseMesAno, montarTabelaFinanceiroRows } from '../../features/financeiro/index.js';
import { resolveTipoRegistroFinanceiro } from './domain.js';
import { normalizeFinanceiroSection } from './validation.js';

export function isOfflineDev() {
  return process.env.OFFLINE_DEV === 'true';
}

export function buildFinanceiroMockResponse(query = {}, context = {}) {
  const { ano, mes } = parseMesAno(query.mes_ano);
  const mes_ano = `${ano}-${String(mes).padStart(2, '0')}`;
  const baseDate = `${mes_ano}-`;
  const receitasRaw = [
    {
      id: 'mock-rec-1',
      descricao: 'Salário',
      tipo: 'receita',
      categoria: 'Salário',
      valor: 7200,
      created_at: `${baseDate}03T09:15:00.000Z`,
      user_id: context.userId,
    },
    {
      id: 'mock-rec-2',
      descricao: 'Freelance',
      tipo: 'receita',
      categoria: 'Servicos',
      valor: 1450,
      created_at: `${baseDate}18T16:20:00.000Z`,
      user_id: context.userId,
    },
  ];
  const gastosVariados = [
    {
      id: 'mock-gasto-1',
      descricao: 'Uber',
      tipo: 'despesa',
      categoria: 'Transporte',
      valor: 42.5,
      created_at: `${baseDate}05T14:30:00.000Z`,
      user_id: context.userId,
    },
    {
      id: 'mock-gasto-2',
      descricao: 'Almoço',
      tipo: 'despesa',
      categoria: 'Alimentação',
      valor: 86.9,
      created_at: `${baseDate}07T12:45:00.000Z`,
      user_id: context.userId,
    },
    {
      id: 'mock-gasto-3',
      descricao: 'Academia',
      tipo: 'despesa',
      categoria: 'Saúde',
      valor: 129,
      created_at: `${baseDate}12T18:00:00.000Z`,
      user_id: context.userId,
    },
    {
      id: 'mock-gasto-4',
      descricao: 'Supermercado',
      tipo: 'despesa',
      categoria: 'Alimentacao',
      valor: 418.35,
      created_at: `${baseDate}13T19:10:00.000Z`,
      user_id: context.userId,
    },
    {
      id: 'mock-gasto-5',
      descricao: 'Farmacia',
      tipo: 'despesa',
      categoria: 'Saude',
      valor: 73.2,
      created_at: `${baseDate}16T10:05:00.000Z`,
      user_id: context.userId,
    },
    {
      id: 'mock-gasto-6',
      descricao: 'Cinema',
      tipo: 'despesa',
      categoria: 'Lazer',
      valor: 64,
      created_at: `${baseDate}20T21:30:00.000Z`,
      user_id: context.userId,
    },
  ];
  const despesasFixasRowsRaw = [
    {
      id: 'mock-fixa-1',
      descricao: 'Aluguel',
      status: 'pago',
      valor: 2450,
      created_at: `${baseDate}01T08:00:00.000Z`,
      user_id: context.userId,
    },
    {
      id: 'mock-fixa-2',
      descricao: 'Conta de luz',
      status: 'pendente',
      pendente_mes: true,
      valor: 320.5,
      created_at: `${baseDate}02T10:30:00.000Z`,
      user_id: context.userId,
    },
    {
      id: 'mock-fixa-3',
      descricao: 'Internet',
      status: 'pago',
      valor: 169.9,
      created_at: `${baseDate}06T11:00:00.000Z`,
      user_id: context.userId,
    },
    {
      id: 'mock-fixa-4',
      descricao: 'Condominio',
      status: 'pendente',
      valor: 690,
      created_at: `${baseDate}08T09:00:00.000Z`,
      user_id: context.userId,
    },
    {
      id: 'mock-fixa-5',
      descricao: 'Seguro do carro',
      status: 'pago',
      valor: 312.75,
      conta_fixa: true,
      created_at: `${baseDate}09T08:30:00.000Z`,
      user_id: context.userId,
    },
    {
      id: 'mock-fixa-6',
      descricao: 'Notebook parcelado',
      status: 'pendente',
      valor: 280,
      parcela_atual: 3,
      parcela_total: 10,
      created_at: `${baseDate}11T08:45:00.000Z`,
      user_id: context.userId,
    },
  ];
  const poupancaRowsRaw = [
    {
      id: 'mock-poupa-1',
      nome_meta: 'Viagem Europa',
      valor_meta: 15000,
      total_acumulado: 5100,
      data_inicio: `${ano}-01-10`,
      progresso: 0.34,
      status_meta: 'em_execucao',
      created_at: `${baseDate}01T08:00:00.000Z`,
      user_id: context.userId,
    },
  ];
  const receitasTabela = montarTabelaFinanceiroRows(receitasRaw, TIPO_REGISTRO_RECEITA);
  const gastosVariadosTabela = montarTabelaFinanceiroRows(gastosVariados, TIPO_REGISTRO_GASTO_VARIADO)
    .map((r) => ({ ...r, tipo_registro: resolveTipoRegistroFinanceiro(r, TIPO_REGISTRO_GASTO_VARIADO) }));
  const despesasFixasTabela = montarTabelaFinanceiroRows(despesasFixasRowsRaw, TIPO_REGISTRO_DESPESA_FIXA);
  const poupancaTabela = montarTabelaFinanceiroRows(poupancaRowsRaw, TIPO_REGISTRO_POUPANCA);

  const receitasTotal = Number(receitasRaw.reduce((sum, row) => sum + (Number(row?.valor) || 0), 0).toFixed(2));
  const despesasVariadasTotal = Number(gastosVariados.reduce((sum, row) => sum + (Number(row?.valor) || 0), 0).toFixed(2));
  const despesasFixasTotal = Number(despesasFixasRowsRaw.reduce((sum, row) => sum + (Number(row?.valor) || 0), 0).toFixed(2));
  const despesasTotais = Number((despesasVariadasTotal + despesasFixasTotal).toFixed(2));
  const saldo = Number((receitasTotal - despesasTotais).toFixed(2));
  const dashboard = {
    receitas: receitasTotal,
    despesas_fixas: despesasFixasTotal,
    despesas_variadas: despesasVariadasTotal,
    despesas_totais: despesasTotais,
    saldo,
    liquido: saldo,
  };

  const response = {
    status: 200,
    data: {
      mes_ano,
      dashboard,
      tabelas: {
        despesas_fixas: despesasFixasTabela,
        gastos_variados: gastosVariadosTabela,
        receitas: receitasTabela,
        poupanca: poupancaTabela,
      },
      poupanca: {
        configurada: true,
        meta_configurada: true,
        total: 5100,
        logs: poupancaTabela,
        meta_ativa: {
          id: 'mock-meta-1',
          nome_meta: 'Viagem Europa',
          valor_meta: 15000,
          data_inicio: `${ano}-01-10`,
          progresso: 0.34,
          status_meta: 'em_execucao',
        },
      },
    },
  };
  response.data = filterMockFinanceiroSection(response.data, query);
  return response;
}

export function filterMockFinanceiroSection(data, query = {}) {
  const section = normalizeFinanceiroSection(query.secao);
  if (!section) return data;
  const base = { mes_ano: data.mes_ano, secao: section };
  if (section === 'data') {
    return {
      ...base,
      dashboard: data.dashboard,
      tabelas: {
        despesas_fixas: data.tabelas?.despesas_fixas || [],
        gastos_variados: data.tabelas?.gastos_variados || [],
        receitas: data.tabelas?.receitas || [],
      },
    };
  }
  return { ...base, poupanca: data.poupanca };
}
