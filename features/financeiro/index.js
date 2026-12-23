export {
  TABLE_FINANCAS,
  TABLE_DESPESAS_FIXAS,
  TIPO_REGISTRO_DESPESA_FIXA,
  TIPO_REGISTRO_GASTO_VARIADO,
  TIPO_REGISTRO_META_POUPANCA,
  TIPO_REGISTRO_POUPANCA,
  TIPO_REGISTRO_RESGATE_POUPANCA,
  TIPO_REGISTRO_RECEITA,
  TABLE_POUPANCA,
  TABLE_POUPANCA_METAS,
  STATUS_PAGO,
  STATUS_PENDENTE,
  CATEGORIAS_GASTO_VARIADO,
  CATEGORIAS_RECEITA,
} from './model/financeiro.js';


export {
  currentMesAnoBrazil,
  canReplicateContaFixaForMes,
  defaultContaFixaUntilMesAno,
  buildReplicationSlotsFromStart,
  seriesDefinitionsFromYearRows,
  slotsNeededForMonth,
  rowMatchesReplicationSlot,
  buildInsertPayloadFromSlot,
  createdAtForMesAno,
  serieEncerradaParaMes,
  selectContaFixaCarryForward,
} from './service/despesaFixaReplication.js';

export {
  inferTipoRegistro,
  parseMesAno,
  rangeMes,
  normalizeFinanceiroCategoriaText,
  canonicalFinanceiroCategoriaLabel,
  filtrarFinancasPorMes,
  classificarFinancas,
  calcularDashboard,
  montarTabelaFinanceiroRows,
  payloadInsertFinanceiro,
  payloadResgatePoupanca,
  payloadEditarPoupanca,
  isResgatePoupancaRow,
  payloadUpdateFinanceiro,
  getBrazilTodayIso,
} from './service/financeiroService.js';
