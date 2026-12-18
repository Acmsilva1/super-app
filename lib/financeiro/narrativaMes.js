/**
 * Narrativa determinística do mês (Financeiro) para o painel "História do mês" da home desktop.
 * Função pura: recebe as linhas cruas do mês atual e do anterior e devolve dados + diagnóstico por regra.
 * Sem categorias (André lança tudo como PIX/débito). Regra do André: nunca devolve "saldo do mês"
 * (nem saldo, nem líquido, nem sobra).
 */
import {
  classificarFinancas,
  filtrarFinancasPorMes,
  getBrazilTodayIso,
} from '../../features/financeiro/service/financeiroService.js';

const MESES_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MES_ANO_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const TOP_SAIDAS = 5;

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

export function isMesAnoValido(value) {
  return MES_ANO_RE.test(String(value || ''));
}

export function mesAnoAnterior(mesAno) {
  const [ano, mes] = String(mesAno).split('-').map(Number);
  const d = new Date(Date.UTC(ano, mes - 2, 1));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
}

export function diasNoMes(mesAno) {
  const [ano, mes] = String(mesAno).split('-').map(Number);
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

const nomeMes = (mesAno) => MESES_PT[Number(String(mesAno).slice(5, 7)) - 1] || String(mesAno);
const capitalizar = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const pct = (value) => Math.abs(value).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';

/** Data do lançamento (YYYY-MM-DD), mesma regra do Financeiro: data_lancamento ou created_at em São Paulo. */
export function dataLancamentoIso(row) {
  const raw = String(row?.data_lancamento || row?.created_at || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date);
}

function gastosPorDia(rows, totalDias) {
  const diario = Array.from({ length: totalDias }, () => 0);
  const maiorDoDia = Array.from({ length: totalDias }, () => null);
  for (const row of rows) {
    const dia = Number(dataLancamentoIso(row).slice(8, 10));
    if (!(dia >= 1 && dia <= totalDias)) continue;
    const valor = Number(row?.valor) || 0;
    diario[dia - 1] += valor;
    if (valor > 0 && (!maiorDoDia[dia - 1] || valor > maiorDoDia[dia - 1].valor)) {
      maiorDoDia[dia - 1] = { valor, descricao: String(row?.descricao || '').trim() };
    }
  }
  return { diario: diario.map(round2), maiorDoDia };
}

function acumulado(diario) {
  let soma = 0;
  return diario.map((v) => { soma += v; return round2(soma); });
}

/** Maiores lançamentos individuais de PIX/débito já ocorridos no mês (até o dia atual). */
function maioresSaidas(rows, diaAtual) {
  return rows
    .map((row) => ({ descricao: String(row?.descricao || '').trim() || 'Sem descrição', dia: Number(dataLancamentoIso(row).slice(8, 10)) || 0, valor: round2(row?.valor) }))
    .filter((r) => r.valor > 0 && r.dia >= 1 && r.dia <= diaAtual)
    .sort((a, b) => b.valor - a.valor || a.dia - b.dia || a.descricao.localeCompare(b.descricao, 'pt-BR'))
    .slice(0, TOP_SAIDAS);
}

const dinheiro = (value) => 'R$ ' + round2(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pctSinal = (value) => (value > 0 ? '+' : value < 0 ? '−' : '') + pct(value);
const ehPaga = (r) => String(r?.status || 'pendente').toLowerCase() === 'pago';
const capMes = (t) => t.charAt(0).toUpperCase() + t.slice(1);

function resumoFixas(rows, soma) {
  const lista = rows || [];
  const pagas = lista.filter(ehPaga);
  const pendentes = lista.filter((r) => !ehPaga(r));
  const valorPagas = soma(pagas);
  const valorPendentes = soma(pendentes);
  const total = round2(valorPagas + valorPendentes);
  return {
    total_quantidade: lista.length,
    total_valor: total,
    pagas_quantidade: pagas.length,
    pagas_valor: valorPagas,
    pendentes_quantidade: pendentes.length,
    pendentes_valor: valorPendentes,
    percentual_pago: total > 0 ? Math.round((valorPagas / total) * 1000) / 10 : 0,
  };
}

function maioresFixas(rows) {
  return (rows || [])
    .map((r) => ({ descricao: String(r?.descricao || '').trim() || 'Sem descrição', valor: round2(r?.valor), status: ehPaga(r) ? 'paga' : 'pendente' }))
    .filter((r) => r.valor > 0)
    .sort((a, b) => b.valor - a.valor || a.descricao.localeCompare(b.descricao, 'pt-BR'))
    .slice(0, 5);
}

function comparar(atual, anterior) {
  const delta = round2(atual - anterior);
  const deltaPct = anterior > 0 ? Math.round((delta / anterior) * 1000) / 10 : null;
  const ritmo = Math.abs(delta) < 0.005 ? 'igual' : (delta > 0 ? 'acima' : 'abaixo');
  return { delta, delta_pct: deltaPct, ritmo };
}

function diaRegistroFixa(row, totalDias) {
  const dia = Number(dataLancamentoIso({ data_lancamento: row?.created_at || row?.data_lancamento }).slice(8, 10));
  return dia >= 1 && dia <= totalDias ? dia : 1;
}

function fixasPorDia(rows, totalDias) {
  const diario = Array.from({ length: totalDias }, () => 0);
  for (const row of rows || []) diario[diaRegistroFixa(row, totalDias) - 1] += Number(row?.valor) || 0;
  return diario.map(round2);
}

function ritmoFixas(fixasAtual, fixasAnterior, diasMes, diasMesAnt, diaAtual) {
  const atualAcum = acumulado(fixasPorDia(fixasAtual, diasMes));
  const antAcum = acumulado(fixasPorDia(fixasAnterior, diasMesAnt));
  return {
    dias: Array.from({ length: Math.max(diasMes, diasMesAnt) }, (_, i) => i + 1),
    atual_acumulado: atualAcum.map((v, i) => (i < diaAtual ? v : null)),
    anterior_acumulado: antAcum,
    projecao_acumulado: Array.from({ length: diasMes }, () => null),
  };
}

function montarCamadaFixas({ mesNome, antNome, fixasAtual, fixasAnterior, diasMes, diasMesAnt, diaAtual, soma }) {
  const atual = resumoFixas(fixasAtual, soma);
  const anterior = resumoFixas(fixasAnterior, soma);
  const cmp = comparar(atual.total_valor, anterior.total_valor);
  let status = 'normal';
  if (cmp.delta_pct !== null && cmp.delta_pct > 25) status = 'critico';
  else if (cmp.delta_pct !== null && cmp.delta_pct > 10) status = 'atencao';
  let headline;
  if (!atual.total_quantidade && !anterior.total_quantidade) headline = mesNome + ' sem despesas fixas';
  else if (cmp.ritmo === 'igual') headline = 'Fixas de ' + mesNome.toLowerCase() + ' no mesmo valor de ' + antNome;
  else if (cmp.delta_pct === null) headline = 'Fixas de ' + mesNome.toLowerCase() + ': sem fixas em ' + antNome + ' para comparar';
  else headline = 'Fixas de ' + mesNome.toLowerCase() + ' ' + pct(cmp.delta_pct) + ' ' + cmp.ritmo + ' de ' + antNome;
  const maiores = maioresFixas(fixasAtual);
  const cards = [
    { label: 'Total de fixas do mês', value: dinheiro(atual.total_valor), context: atual.total_quantidade + (atual.total_quantidade === 1 ? ' conta lançada' : ' contas lançadas'), pill: cmp.delta_pct == null ? '' : pctSinal(cmp.delta_pct), tone: cmp.ritmo === 'acima' ? 'acima' : (cmp.ritmo === 'abaixo' ? 'abaixo' : '') },
    { label: 'Pagas', value: dinheiro(atual.pagas_valor), context: atual.pagas_quantidade + ' de ' + atual.total_quantidade + ' fixas · ' + pct(atual.percentual_pago) + ' do valor', pill: '', tone: 'positivo' },
    { label: 'Pendentes', value: atual.pendentes_quantidade ? dinheiro(atual.pendentes_valor) : 'Nenhuma', context: atual.pendentes_quantidade + (atual.pendentes_quantidade === 1 ? ' conta em aberto' : ' contas em aberto'), pill: '', tone: atual.pendentes_quantidade ? 'pendente' : '' },
    { label: 'Maior fixa do mês', value: maiores[0] ? dinheiro(maiores[0].valor) : '—', context: maiores[0] ? maiores[0].descricao + ' · ' + (maiores[0].status === 'paga' ? 'Paga' : 'Pendente') : 'Sem fixas neste mês', pill: '', tone: '' },
  ];
  return {
    id: 'fixas',
    tipo_grafico: 'linha',
    headline,
    status,
    cards,
    comparativo: { ...cmp, atual: atual.total_valor, anterior: anterior.total_valor },
    // Ritmo dia a dia das fixas pelo dia de registro (created_at); sem data, cai no dia 1.
    ritmo: ritmoFixas(fixasAtual, fixasAnterior, diasMes, diasMesAnt, diaAtual),
    barras: {
      categorias: ['Total do mês', 'Pagas', 'Pendentes'],
      atual: [atual.total_valor, atual.pagas_valor, atual.pendentes_valor],
      anterior: [anterior.total_valor, anterior.pagas_valor, anterior.pendentes_valor],
    },
    fixas: atual,
    fixas_anterior: anterior,
    maiores,
    lista_titulo: 'Maiores despesas fixas do mês',
  };
}

function montarCamadaReceitas({ mesAno, mesNome, antNome, receitasAtual, receitasAnterior, diasMes, diasMesAnt, diaAtual, parcial, soma }) {
  const atualDia = gastosPorDia(receitasAtual, diasMes);
  const antDia = gastosPorDia(receitasAnterior, diasMesAnt);
  const atualAcum = acumulado(atualDia.diario);
  const antAcum = acumulado(antDia.diario);
  const corte = Math.min(diaAtual, diasMesAnt);
  const ateHoje = diaAtual > 0 ? atualAcum[diaAtual - 1] : 0;
  const antMesmoDia = corte > 0 ? antAcum[corte - 1] : 0;
  const cmp = comparar(ateHoje, antMesmoDia);
  // Receita acima do mês anterior é positivo: só preocupa quando fica abaixo.
  let status = 'normal';
  if (cmp.delta_pct !== null && cmp.delta_pct < -25) status = 'critico';
  else if (cmp.delta_pct !== null && cmp.delta_pct < -10) status = 'atencao';
  let headline;
  if (!soma(receitasAtual) && !soma(receitasAnterior)) headline = mesNome + ' ainda sem receitas';
  else if (diaAtual === 0) headline = mesNome + ' ainda não começou';
  else if (cmp.ritmo === 'igual') headline = 'Receitas de ' + mesNome.toLowerCase() + ' no mesmo nível de ' + antNome + (parcial ? ' até o dia ' + diaAtual : '');
  else if (cmp.delta_pct === null) headline = 'Receitas de ' + mesNome.toLowerCase() + ': sem receitas em ' + antNome + ' para comparar';
  else headline = 'Receitas de ' + mesNome.toLowerCase() + ' ' + pct(cmp.delta_pct) + ' ' + cmp.ritmo + ' de ' + antNome + (parcial ? ' até o dia ' + diaAtual : '');
  const entradas = receitasAtual
    .map((r) => ({ descricao: String(r?.descricao || '').trim() || 'Sem descrição', dia: Number(dataLancamentoIso(r).slice(8, 10)) || 0, valor: round2(r?.valor) }))
    .filter((r) => r.valor > 0 && r.dia >= 1 && r.dia <= diaAtual)
    .sort((a, b) => b.valor - a.valor || a.dia - b.dia)
    .slice(0, 5);
  const ateAgora = receitasAtual.filter((r) => { const d = Number(dataLancamentoIso(r).slice(8, 10)); return d >= 1 && d <= diaAtual; });
  const anteriorTotal = antAcum.length ? antAcum[antAcum.length - 1] : 0;
  const cards = [
    { label: parcial ? 'Receitas até hoje' : 'Receitas no mês', value: dinheiro(ateHoje), context: dinheiro(ateHoje) + ' vs. ' + dinheiro(antMesmoDia) + ' em ' + antNome + (parcial ? ' até o mesmo dia' : ''), pill: cmp.delta_pct == null ? '' : pctSinal(cmp.delta_pct), tone: cmp.ritmo === 'acima' ? 'positivo' : (cmp.ritmo === 'abaixo' ? 'negativo' : '') },
    { label: 'Lançamentos de receita', value: String(ateAgora.length), context: ateAgora.length ? 'Maior entrada: ' + (entradas[0]?.descricao || '') : 'Nenhuma receita até agora', pill: '', tone: '' },
    { label: 'Maior entrada do mês', value: entradas[0] ? dinheiro(entradas[0].valor) : '—', context: entradas[0] ? String(entradas[0].dia).padStart(2, '0') + '/' + mesAno.slice(5, 7) + ' · ' + entradas[0].descricao : 'Nenhuma receita até agora', pill: '', tone: '' },
    { label: capMes(antNome) + ' no mês inteiro', value: dinheiro(anteriorTotal), context: parcial ? 'Referência do mês anterior fechado' : 'Total do mês anterior', pill: '', tone: '' },
  ];
  return {
    id: 'receitas',
    tipo_grafico: 'linha',
    headline,
    status,
    cards,
    comparativo: { ...cmp, atual: ateHoje, anterior: antMesmoDia },
    ritmo: {
      dias: Array.from({ length: Math.max(diasMes, diasMesAnt) }, (_, i) => i + 1),
      atual_acumulado: atualAcum.map((v, i) => (i < diaAtual ? v : null)),
      anterior_acumulado: antAcum,
      projecao_acumulado: Array.from({ length: diasMes }, () => null),
    },
    maiores: entradas,
    lista_titulo: 'Maiores entradas do mês',
  };
}

/**
 * @param {object} p
 * @param {string} p.mesAno YYYY-MM
 * @param {string} [p.hojeIso] YYYY-MM-DD (padrão: hoje em São Paulo)
 * @param {Array} p.financasAtual linhas de tb_financas do mês (receitas + gastos)
 * @param {Array} p.financasAnterior
 * @param {Array} p.fixasAtual linhas de tb_despesas_fixas do mês
 * @param {Array} p.fixasAnterior
 */
export function montarNarrativaMes({ mesAno, hojeIso = getBrazilTodayIso(), financasAtual = [], financasAnterior = [], fixasAtual = [], fixasAnterior = [] } = {}) {
  if (!isMesAnoValido(mesAno)) throw new Error('mes_ano invalido');
  const anterior = mesAnoAnterior(mesAno);
  const [ano, mes] = mesAno.split('-').map(Number);
  const [anoAnt, mesAnt] = anterior.split('-').map(Number);
  const diasMes = diasNoMes(mesAno);
  const diasMesAnt = diasNoMes(anterior);
  const hojeMes = String(hojeIso || '').slice(0, 7);
  let diaAtual;
  if (hojeMes === mesAno) diaAtual = Math.min(diasMes, Math.max(1, Number(String(hojeIso).slice(8, 10)) || 1));
  else if (hojeMes > mesAno) diaAtual = diasMes; // mês fechado
  else diaAtual = 0; // mês futuro
  const parcial = diaAtual > 0 && diaAtual < diasMes;

  const finAtual = filtrarFinancasPorMes(financasAtual, ano, mes);
  const finAnt = filtrarFinancasPorMes(financasAnterior, anoAnt, mesAnt);
  const atualCls = classificarFinancas(finAtual);
  const antCls = classificarFinancas(finAnt);
  const soma = (rows) => round2((rows || []).reduce((acc, r) => acc + (Number(r?.valor) || 0), 0));

  const atualDia = gastosPorDia(atualCls.gastosVariados, diasMes);
  const antDia = gastosPorDia(antCls.gastosVariados, diasMesAnt);
  const atualAcum = acumulado(atualDia.diario);
  const antAcum = acumulado(antDia.diario);

  const corte = Math.min(diaAtual, diasMesAnt);
  const atualAteHoje = diaAtual > 0 ? atualAcum[diaAtual - 1] : 0;
  const antAteMesmoDia = corte > 0 ? antAcum[corte - 1] : 0;
  const delta = round2(atualAteHoje - antAteMesmoDia);
  const deltaPct = antAteMesmoDia > 0 ? Math.round((delta / antAteMesmoDia) * 1000) / 10 : null;
  const ritmo = Math.abs(delta) < 0.005 ? 'igual' : (delta > 0 ? 'acima' : 'abaixo');

  // Projeção linear: média diária até hoje mantida até o fim do mês.
  const mediaDiaria = diaAtual > 0 ? round2(atualAteHoje / diaAtual) : 0;
  const projecaoFechamento = diaAtual > 0 ? (parcial ? round2((atualAteHoje / diaAtual) * diasMes) : atualAteHoje) : 0;
  const anteriorTotal = antAcum.length ? antAcum[antAcum.length - 1] : 0;
  const projecaoSerie = Array.from({ length: diasMes }, (_, i) => {
    const dia = i + 1;
    if (!parcial || dia < diaAtual) return null;
    if (dia === diaAtual) return atualAteHoje;
    return round2(atualAteHoje + ((projecaoFechamento - atualAteHoje) * (dia - diaAtual)) / (diasMes - diaAtual));
  });

  // Picos: dias já decorridos do mês atual, do maior para o menor.
  const picos = atualDia.diario
    .map((valor, i) => ({ dia: i + 1, valor, descricao: atualDia.maiorDoDia[i]?.descricao || '' }))
    .filter((p) => p.dia <= diaAtual && p.valor > 0)
    .sort((a, b) => b.valor - a.valor || a.dia - b.dia)
    .slice(0, 3);

  const saidas = maioresSaidas(atualCls.gastosVariados, diaAtual);

  // Fixas do mês: pagas x pendentes.
  const fixas = resumoFixas(fixasAtual, soma);
  const pendentes = (fixasAtual || []).filter((r) => !ehPaga(r));

  const totais = {
    receitas: soma(atualCls.receitas),
    fixas: soma(fixasAtual),
    variadas: soma(atualCls.gastosVariados),
    anterior: {
      receitas: soma(antCls.receitas),
      fixas: soma(fixasAnterior),
      variadas: soma(antCls.gastosVariados),
      variadas_ate_mesmo_dia: antAteMesmoDia,
    },
  };
  totais.despesas = round2(totais.fixas + totais.variadas);
  totais.anterior.despesas = round2(totais.anterior.fixas + totais.anterior.variadas);

  // Status por regra.
  const mediaBruta = diaAtual > 0 ? atualAteHoje / diaAtual : 0;
  const picoForaPadrao = picos.length > 0 && mediaBruta > 0 && picos[0].valor > 3 * mediaBruta && picos[0].valor >= 100;
  let status = 'normal';
  if (deltaPct !== null && deltaPct > 25) status = 'critico';
  else if (deltaPct !== null && deltaPct > 10) status = 'atencao';
  if (picoForaPadrao && status === 'normal') status = 'atencao';

  // Manchete curta de 1 linha: só o ritmo geral do mês.
  const semDados = !totais.receitas && !totais.despesas && !totais.anterior.despesas && !totais.anterior.receitas;
  const mesNome = capitalizar(nomeMes(mesAno));
  const antNome = nomeMes(anterior);
  let headline;
  if (semDados) headline = mesNome + ' ainda sem lançamentos';
  else if (diaAtual === 0) headline = mesNome + ' ainda não começou';
  else if (ritmo === 'igual') headline = mesNome + ' no mesmo ritmo de ' + antNome + (parcial ? ' até o dia ' + diaAtual : '');
  else if (deltaPct === null) headline = mesNome + ': sem gastos PIX/débito em ' + antNome + ' para comparar';
  else headline = mesNome + ' ' + pct(deltaPct) + ' ' + ritmo + ' de ' + antNome + (parcial ? ' até o dia ' + diaAtual : '');

  const annotations = [];
  if (picos.length) annotations.push({ dia: picos[0].dia, texto: 'Pico do mês' });

  const camadaPix = {
    id: 'pix_debito',
    tipo_grafico: 'linha',
    headline,
    status,
    cards: [
      { label: parcial ? 'Acumulado até hoje' : 'Acumulado no mês', value: dinheiro(atualAteHoje), context: dinheiro(atualAteHoje) + ' vs. ' + dinheiro(antAteMesmoDia) + ' em ' + antNome + (parcial ? ' até o mesmo dia' : ''), pill: deltaPct == null ? '' : pctSinal(deltaPct), tone: ritmo === 'acima' ? 'acima' : (ritmo === 'abaixo' ? 'abaixo' : '') },
      { label: parcial ? 'Ritmo e projeção' : 'Ritmo do mês', value: dinheiro(mediaDiaria) + '/dia', context: (parcial ? 'Projeção de fechamento ~' + dinheiro(projecaoFechamento) + ' · ' : '') + (anteriorTotal ? 'vs. ' + dinheiro(anteriorTotal) + ' em ' + antNome : antNome + ' não teve gastos PIX/débito'), pill: '', tone: '' },
      { label: 'Maior pico do mês', value: picos[0] ? dinheiro(picos[0].valor) : '—', context: picos[0] ? String(picos[0].dia).padStart(2, '0') + '/' + mesAno.slice(5, 7) + (picos[0].descricao ? ' · ' + picos[0].descricao : '') : 'Nenhum gasto PIX/débito até agora', pill: '', tone: '' },
      { label: 'Fixas pendentes', value: fixas.pendentes_quantidade ? fixas.pendentes_quantidade + (fixas.pendentes_quantidade === 1 ? ' conta · ' : ' contas · ') + dinheiro(fixas.pendentes_valor) : 'Nenhuma', context: fixas.total_quantidade ? fixas.pagas_quantidade + ' de ' + fixas.total_quantidade + ' fixas já pagas' : 'Sem fixas neste mês', pill: '', tone: fixas.pendentes_quantidade ? 'pendente' : '' },
    ],
    maiores: saidas,
    lista_titulo: 'Maiores saídas PIX do mês',
  };
  const camadas = {
    pix_debito: camadaPix,
    fixas: montarCamadaFixas({ mesNome, antNome, fixasAtual, fixasAnterior, diasMes, diasMesAnt, diaAtual, soma }),
    receitas: montarCamadaReceitas({ mesAno, mesNome, antNome, receitasAtual: atualCls.receitas, receitasAnterior: antCls.receitas, diasMes, diasMesAnt, diaAtual, parcial, soma }),
  };

  return {
    mes_ano: mesAno,
    mes_anterior: anterior,
    hoje: String(hojeIso || ''),
    dia_atual: diaAtual,
    dias_no_mes: diasMes,
    parcial,
    totais,
    ritmo: {
      dias: Array.from({ length: Math.max(diasMes, diasMesAnt) }, (_, i) => i + 1),
      atual_diario: atualDia.diario,
      atual_acumulado: atualAcum.map((v, i) => (i < diaAtual ? v : null)),
      anterior_acumulado: antAcum,
      projecao_acumulado: projecaoSerie,
    },
    comparativo: { delta_variadas_ate_hoje: delta, delta_pct: deltaPct, ritmo },
    projecao: {
      media_diaria: mediaDiaria,
      fechamento: projecaoFechamento,
      anterior_total: anteriorTotal,
      delta_vs_anterior_total: round2(projecaoFechamento - anteriorTotal),
    },
    picos,
    maiores_saidas: saidas,
    fixas,
    fixas_pendentes: { quantidade: fixas.pendentes_quantidade, valor: fixas.pendentes_valor },
    headline,
    status,
    annotations,
    camada_padrao: 'pix_debito',
    camadas,
  };
}
