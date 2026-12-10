import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakePostgrest } from '../fixtures/fakePostgrest.js';

const holder = vi.hoisted(() => ({ db: null }));
vi.mock('../../lib/supabase.js', () => ({
  get supabase() { return holder.db.client; },
}));

const { obterFinanceiroMes, removerRegistro, atualizarRegistro, criarRegistro } = await import('../../lib/financeiro/service.js');
const { financeiroRepository } = await import('../../lib/financeiro/repository.js');

const ANA = '11111111-1111-4111-8111-111111111111';
const BETO = '22222222-2222-4222-8222-222222222222';

beforeEach(() => {
  holder.db = createFakePostgrest({
    tb_financas: [
      { id: 10, descricao: 'salario Ana', valor: 5000, tipo: 'receita', user_id: ANA, created_at: '2026-12-05T12:00:00.000Z', data_lancamento: '2026-12-05' },
      { id: 20, descricao: 'mercado Beto', valor: 300, tipo: 'gasto', tipo_gasto: 'variado', user_id: BETO, created_at: '2026-12-06T12:00:00.000Z', data_lancamento: '2026-12-06' },
    ],
    tb_despesas_fixas: [
      { id: 30, descricao: 'aluguel Ana', valor: 1500, status: 'pendente', user_id: ANA, created_at: '2026-12-01T12:00:00.000Z' },
    ],
    tb_poupanca: [],
  });
});

describe('Financeiro: um usuário não acessa dados de outro', () => {
  it('a listagem do mês traz só os lançamentos do próprio usuário', async () => {
    const res = await obterFinanceiroMes({ mes_ano: '2026-12', secao: 'data' }, { userId: BETO });
    expect(res.status).toBe(200);
    const texto = JSON.stringify(res.data);
    expect(texto).toContain('mercado Beto');
    expect(texto).not.toContain('salario Ana');
    expect(texto).not.toContain('aluguel Ana');
  });

  it('excluir pelo id de outro usuário não apaga nada', async () => {
    await removerRegistro({ body: { id: 10, tipo_registro: 'receita' } }, { userId: BETO });
    await removerRegistro({ body: { id: 30, tipo_registro: 'despesa_fixa' } }, { userId: BETO });
    expect(holder.db.rows('tb_financas').some((r) => r.id === 10)).toBe(true);
    expect(holder.db.rows('tb_despesas_fixas').some((r) => r.id === 30)).toBe(true);
  });

  it('excluir sem tipo procura só nas linhas do usuário e responde 404', async () => {
    const res = await removerRegistro({ body: { id: 10 } }, { userId: BETO });
    expect(res.status).toBe(404);
    expect(holder.db.rows('tb_financas').some((r) => r.id === 10)).toBe(true);
  });

  it('editar o id de outro usuário não altera o registro', async () => {
    await atualizarRegistro({ id: 10, tipo_registro: 'receita', descricao: 'invadido', valor: 1 }, { userId: BETO });
    expect(holder.db.rows('tb_financas').find((r) => r.id === 10)).toMatchObject({ descricao: 'salario Ana', valor: 5000, user_id: ANA });
  });

  it('criar grava sempre no próprio usuário, mesmo com user_id de outro no corpo', async () => {
    const res = await criarRegistro({ tipo_registro: 'receita', descricao: 'freela', valor: 100, user_id: ANA, data_lancamento: '2026-12-07' }, { userId: BETO });
    expect(res.status).toBe(201);
    const criado = holder.db.rows('tb_financas').find((r) => r.descricao === 'freela');
    expect(criado.user_id).toBe(BETO);
  });

  it('criar despesa fixa do mês (conta fixa e parcelada) grava no próprio usuário', async () => {
    const fixa = await criarRegistro({ tipo_registro: 'despesa_fixa', descricao: 'internet', valor: 99, conta_fixa: true, mes_ano: '2026-12', user_id: ANA }, { userId: BETO });
    expect(fixa.status).toBe(201);
    const parcelada = await criarRegistro({ tipo_registro: 'despesa_fixa', descricao: 'geladeira', valor: 300, parcelas: true, parcela_atual: 1, parcela_total: 3, mes_ano: '2026-12' }, { userId: BETO });
    expect(parcelada.status).toBe(201);
    const novas = holder.db.rows('tb_despesas_fixas').filter((r) => ['internet', 'geladeira'].includes(r.descricao));
    expect(novas.length).toBeGreaterThanOrEqual(2);
    expect(novas.every((r) => r.user_id === BETO)).toBe(true);
  });

  it('sem usuário na sessão o repositório recusa montar consultas', () => {
    expect(() => financeiroRepository({})).toThrow('scope_actor_required');
    expect(() => financeiroRepository({ userId: '' })).toThrow('scope_actor_required');
  });

  it('o dono do próprio registro consegue excluir', async () => {
    const res = await removerRegistro({ body: { id: 20, tipo_registro: 'gasto_variado' } }, { userId: BETO });
    expect(res.status).toBe(200);
    expect(holder.db.rows('tb_financas').some((r) => r.id === 20)).toBe(false);
  });
});
