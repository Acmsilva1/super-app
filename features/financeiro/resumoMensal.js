/** Resumo mensal do Financeiro: mesma conta e mesmas linhas para o hub do Financeiro e para o card da tela inicial. */

const NOMES_MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** Totais do mês a partir da resposta de /api/financeiro (seções data + poupanca). */
export function resumoMensalFromData(data) {
  const dashboard = data?.dashboard || {};
  const receitas = Number(dashboard.receitas) || 0;
  const fixas = Number(dashboard.despesas_fixas) || 0;
  const variadas = Number(dashboard.despesas_variadas) || 0;
  const poupanca = Number(data?.poupanca?.total || 0);
  return { receitas, fixas, variadas, poupanca, saldo: receitas - fixas - variadas };
}

/** Linhas <li> do resumo (Receita, Despesas fixas, PIX/débito, Poupança, Saldo). */
export function resumoMensalRowsHtml(resumo, money) {
  const row = (label, value, tone = '', extra = '') => `<li class="fin-kv${extra}"><span class="fin-kv__label">${label}</span><span class="fin-kv__value${tone}">${money(value)}</span></li>`;
  return [
    row('Receita do mês', resumo.receitas, ' is-pos'),
    row('Despesas fixas', resumo.fixas, ' is-neg'),
    row('Gastos PIX / débito', resumo.variadas, ' is-neg'),
    row('Poupança acumulada', resumo.poupanca),
    row('Saldo do mês', resumo.saldo, resumo.saldo < 0 ? ' is-neg' : ' is-pos', ' fin-kv--total'),
  ].join('');
}

/** Ex.: 2026-12 → "Dezembro/2026". */
export function mesAnoExtenso(mesAno) {
  const m = String(mesAno || '').match(/^(\d{4})-(\d{2})$/);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return String(mesAno || '');
  return `${NOMES_MES[Number(m[2]) - 1]}/${m[1]}`;
}
