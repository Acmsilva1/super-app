import { describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({
  criarRegistro: vi.fn(async (body, ctx) => ({ status: 201, data: { body, ctx } })),
  atualizarRegistro: vi.fn(async (body, ctx) => ({ status: 200, data: { body, ctx } })),
  removerRegistro: vi.fn(async (input, ctx) => ({ status: 200, data: { input, ctx } })),
  obterFinanceiroMes: vi.fn(),
  garantirDespesasFixasMes: vi.fn(),
  materializeDespesasFixasMes: vi.fn(),
}));
vi.mock('../../lib/financeiro/service.js', () => service);

const facade = await import('../../lib/financeiroShared.js');
const validation = await import('../../lib/financeiro/validation.js');
const domain = await import('../../lib/financeiro/domain.js');

describe('Financeiro: camada de validação', () => {
  it('seção aceita só data e poupanca', () => {
    expect(validation.normalizeFinanceiroSection(' DATA ')).toBe('data');
    expect(validation.normalizeFinanceiroSection('poupanca')).toBe('poupanca');
    expect(validation.normalizeFinanceiroSection('usuarios')).toBe('');
  });

  it('paginação limita página e tamanho', () => {
    expect(validation.parseFinanceiroPage({})).toEqual({ page: 1, limit: 50, from: 0, to: 50 });
    expect(validation.parseFinanceiroPage({ page: '3', limit: '1000' })).toEqual({ page: 3, limit: 100, from: 200, to: 300 });
    expect(validation.parseFinanceiroPage({ page: '-5', limit: '1' }).page).toBe(1);
  });

  it('replicar_futuro só com true explícito', () => {
    expect(validation.parseReplicarFuturoFlag({ replicar_futuro: 'true' })).toBe(true);
    expect(validation.parseReplicarFuturoFlag({ replicar_futuro: 1 })).toBe(false);
    expect(validation.normalizeDate('2026-12-10T10:00:00Z')).toBe('2026-12-10');
    expect(validation.normalizeDate('10/12/2026')).toBeNull();
  });
});

describe('Financeiro: camada de domínio', () => {
  it('mapeia tipo de registro para a tabela', () => {
    expect(domain.tableForTipoRegistro('despesa_fixa')).toBe('tb_despesas_fixas');
    expect(domain.tableForTipoRegistro('poupanca')).toBe('tb_poupanca');
    expect(domain.tableForTipoRegistro('receita')).toBe('tb_financas');
  });

  it('traduz erros das operações atômicas sem vazar detalhes', () => {
    expect(domain.financeiroAtomicError({ code: '42501' })).toEqual({ status: 403, data: { error: 'Acesso nao autorizado.' } });
    expect(domain.financeiroAtomicError({ code: 'XX000', message: 'detalhe interno' }).data.error).not.toContain('detalhe');
  });

  it('identifica parcelas', () => {
    expect(domain.isParcelaRow({ parcela_atual: 2, parcela_total: 10 })).toBe(true);
    expect(domain.isParcelaRow({ parcela_atual: null, parcela_total: null })).toBe(false);
  });
});

describe('Financeiro: fachada HTTP → serviço', () => {
  const ctx = { userId: 'u1', isAdmin: false };

  it('criar e atualizar passam o corpo já lido (JSON em texto também)', async () => {
    await facade.criarRegistroFinanceiro({ body: '{"descricao":"x"}', headers: {} }, ctx);
    expect(service.criarRegistro).toHaveBeenCalledWith({ descricao: 'x' }, ctx);
    await facade.atualizarRegistroFinanceiro({ body: { id: 1 }, headers: {} }, ctx);
    expect(service.atualizarRegistro).toHaveBeenCalledWith({ id: 1 }, ctx);
  });

  it('remover passa corpo e query', async () => {
    await facade.removerRegistroFinanceiro({ body: {}, query: { id: '7', tipo_registro: 'receita' }, headers: {} }, ctx);
    expect(service.removerRegistro).toHaveBeenCalledWith({ body: {}, query: { id: '7', tipo_registro: 'receita' } }, ctx);
  });
});
