import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakePostgrest } from '../fixtures/fakePostgrest.js';
import { payloadEditarPoupanca, payloadInsertFinanceiro, isResgatePoupancaRow } from '../../features/financeiro/index.js';

const holder = vi.hoisted(() => ({ db: null }));
vi.mock('../../lib/supabase.js', () => ({
  get supabase() { return holder.db.client; },
}));

const { editarLancamentoPoupanca, obterFinanceiroMes } = await import('../../lib/financeiro/service.js');

const ANA = '11111111-1111-4111-8111-111111111111';
const BETO = '22222222-2222-4222-8222-222222222222';

describe('payloadEditarPoupanca', () => {
  const deposito = { id: 1, valor: 9000, descricao: 'Poupança', motivo_resgate: null };
  const retirada = { id: 2, valor: -1500, descricao: 'Resgate', motivo_resgate: 'carro' };

  it('depósito: troca valor e descrição; descrição vazia volta a "Poupança"', () => {
    expect(payloadEditarPoupanca({ id: 1, valor: '8500.456', descricao: ' 13º salário ' }, deposito))
      .toEqual({ isResgate: false, payload: { valor: 8500.46, descricao: '13º salário' } });
    expect(payloadEditarPoupanca({ id: 1, valor: 10, descricao: '' }, deposito).payload.descricao).toBe('Poupança');
  });

  it('retirada: mantém o valor negativo e exige motivo', () => {
    expect(payloadEditarPoupanca({ id: 2, valor: 1200, descricao: 'conserto do carro' }, retirada))
      .toEqual({ isResgate: true, payload: { valor: -1200, motivo_resgate: 'conserto do carro' } });
    expect(payloadEditarPoupanca({ id: 2, valor: 1200, descricao: ' ' }, retirada).error).toMatch(/motivo/);
  });

  it('recusa valor zero, negativo, inválido, texto longo e id ausente', () => {
    for (const valor of [0, -5, 'abc', null]) expect(payloadEditarPoupanca({ id: 1, valor }, deposito).error).toMatch(/valor/);
    expect(payloadEditarPoupanca({ id: 1, valor: 1, descricao: 'x'.repeat(241) }, deposito).error).toMatch(/240/);
    expect(payloadEditarPoupanca({ valor: 1 }, deposito).error).toMatch(/id/);
  });

  it('identifica retirada por valor negativo ou motivo', () => {
    expect(isResgatePoupancaRow({ valor: -1 })).toBe(true);
    expect(isResgatePoupancaRow({ valor: 1, motivo_resgate: 'x' })).toBe(true);
    expect(isResgatePoupancaRow({ valor: 1, motivo_resgate: '' })).toBe(false);
  });

  it('novo depósito aceita descrição opcional de até 240 caracteres', () => {
    expect(payloadInsertFinanceiro({ tipo_registro: 'poupanca', valor: 100, descricao: 'Sobra do mês' }).payload.descricao).toBe('Sobra do mês');
    expect(payloadInsertFinanceiro({ tipo_registro: 'poupanca', valor: 100 }).payload.descricao).toBe('Poupança');
    expect(payloadInsertFinanceiro({ tipo_registro: 'poupanca', valor: 100, descricao: 'x'.repeat(241) }).error).toMatch(/240/);
  });
});

describe('editarLancamentoPoupanca', () => {
  beforeEach(() => {
    holder.db = createFakePostgrest({
      tb_poupanca: [
        { id: 1, descricao: 'Poupança', valor: 4000, motivo_resgate: null, data_lancamento: '2026-09-01', user_id: ANA, created_at: '2026-09-01T23:20:00.000Z' },
        { id: 2, descricao: 'Resgate', valor: -1500, motivo_resgate: 'contas', data_lancamento: '2026-09-25', user_id: ANA, created_at: '2026-09-25T10:25:00.000Z' },
        { id: 3, descricao: 'Poupança', valor: 9000, motivo_resgate: null, data_lancamento: '2026-12-04', user_id: ANA, created_at: '2026-12-04T16:51:00.000Z' },
        { id: 9, descricao: 'Poupança', valor: 700, motivo_resgate: null, data_lancamento: '2026-12-01', user_id: BETO, created_at: '2026-12-01T12:00:00.000Z' },
      ],
    });
  });
  const linha = (id) => holder.db.rows('tb_poupanca').find((r) => r.id === id);

  it('edita valor e descrição do depósito sem mexer na data', async () => {
    const res = await editarLancamentoPoupanca({ id: 3, valor: 8000, descricao: '13º salário' }, { userId: ANA });
    expect(res.status).toBe(200);
    expect(linha(3)).toMatchObject({ valor: 8000, descricao: '13º salário', data_lancamento: '2026-12-04', created_at: '2026-12-04T16:51:00.000Z', user_id: ANA });
    expect(res.data).toMatchObject({ tipo_registro: 'poupanca', total_acumulado: 10500 });
  });

  it('edita valor e motivo da retirada mantendo o sinal negativo', async () => {
    const res = await editarLancamentoPoupanca({ id: 2, valor: 1000, descricao: 'conta de luz' }, { userId: ANA });
    expect(res.status).toBe(200);
    expect(linha(2)).toMatchObject({ valor: -1000, motivo_resgate: 'conta de luz', descricao: 'Resgate', data_lancamento: '2026-09-25' });
    expect(res.data).toMatchObject({ tipo_registro: 'resgate_poupanca', total_acumulado: 12000 });
  });

  it('o total acumulado da tela segue a soma depois da edição', async () => {
    await editarLancamentoPoupanca({ id: 3, valor: 5000, descricao: '' }, { userId: ANA });
    const mes = await obterFinanceiroMes({ mes_ano: '2026-12', secao: 'poupanca' }, { userId: ANA });
    const soma = mes.data.poupanca.logs.reduce((acc, r) => acc + Number(r.valor), 0);
    expect(soma).toBe(7500);
  });

  it('recusa edição que deixaria a poupança negativa', async () => {
    const retirada = await editarLancamentoPoupanca({ id: 2, valor: 13001, descricao: 'contas' }, { userId: ANA });
    expect(retirada.status).toBe(400);
    expect(retirada.data.error).toMatch(/negativa/);
    expect(linha(2).valor).toBe(-1500);
    const deposito = await editarLancamentoPoupanca({ id: 1, valor: 1, descricao: '' }, { userId: ANA });
    expect(deposito.status).toBe(200);
    const deposito2 = await editarLancamentoPoupanca({ id: 3, valor: 400, descricao: '' }, { userId: ANA });
    expect(deposito2.status).toBe(400);
    expect(linha(3).valor).toBe(9000);
  });

  it('não edita lançamento de outro usuário', async () => {
    const res = await editarLancamentoPoupanca({ id: 9, valor: 1, descricao: 'invadido' }, { userId: ANA });
    expect(res.status).toBe(404);
    expect(linha(9)).toMatchObject({ valor: 700, descricao: 'Poupança', user_id: BETO });
  });

  it('valida antes de gravar', async () => {
    const res = await editarLancamentoPoupanca({ id: 3, valor: 0, descricao: '' }, { userId: ANA });
    expect(res.status).toBe(400);
    expect(linha(3).valor).toBe(9000);
    expect((await editarLancamentoPoupanca({ valor: 10 }, { userId: ANA })).status).toBe(400);
  });
});
