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

/** Itens do resumo na ordem de exibição; o último é o saldo. tone: 'pos' | 'neg' | ''. */
export function resumoMensalItens(resumo) {
  return [
    { key: 'receitas', label: 'Receita do mês', value: resumo.receitas, tone: 'pos' },
    { key: 'fixas', label: 'Despesas fixas', value: resumo.fixas, tone: 'neg' },
    { key: 'variadas', label: 'Gastos PIX / débito', value: resumo.variadas, tone: 'neg' },
    { key: 'poupanca', label: 'Poupança acumulada', value: resumo.poupanca, tone: '' },
    { key: 'saldo', label: 'Saldo do mês', value: resumo.saldo, tone: resumo.saldo < 0 ? 'neg' : 'pos' },
  ];
}

/** Linhas <li> do resumo (Receita, Despesas fixas, PIX/débito, Poupança, Saldo). */
export function resumoMensalRowsHtml(resumo, money) {
  return resumoMensalItens(resumo).map((item) => {
    const extra = item.key === 'saldo' ? ' fin-kv--total' : '';
    const tone = item.tone ? ` is-${item.tone}` : '';
    return `<li class="fin-kv${extra}"><span class="fin-kv__label">${item.label}</span><span class="fin-kv__value${tone}">${money(item.value)}</span></li>`;
  }).join('');
}

/** Ex.: 2026-12 → "Dezembro/2026". */
export function mesAnoExtenso(mesAno) {
  const m = String(mesAno || '').match(/^(\d{4})-(\d{2})$/);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return String(mesAno || '');
  return `${NOMES_MES[Number(m[2]) - 1]}/${m[1]}`;
}
