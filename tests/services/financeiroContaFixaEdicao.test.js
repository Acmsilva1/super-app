import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakePostgrest } from '../fixtures/fakePostgrest.js';

const holder = vi.hoisted(() => ({ db: null }));
vi.mock('../../lib/supabase.js', () => ({
  get supabase() { return holder.db.client; },
}));

const { atualizarRegistro, criarRegistro } = await import('../../lib/financeiro/service.js');

const USER_ID = '11111111-1111-4111-8111-111111111111';
const ctx = { userId: USER_ID, currentMesAno: '2026-12' };

const contaFixaRow = (extra) => ({
  descricao: 'Internet Fibra',
  valor: 120,
  status: 'pendente',
  pendente_mes: false,
  conta_fixa: true,
  parcela_atual: null,
  parcela_total: null,
  serie_id: 'serie-net',
  user_id: USER_ID,
  ...extra,
});

const parcelaRow = (extra) => ({
  descricao: 'Notebook',
  valor: 500,
  status: 'pendente',
  pendente_mes: false,
  conta_fixa: false,
  serie_id: 'serie-note',
  user_id: USER_ID,
  ...extra,
});

describe('Edição e criação de conta fixa com regra dinâmica (mesAno >= mesAtual)', () => {
  beforeEach(() => {
    holder.db = createFakePostgrest({
      tb_despesas_fixas: [
        contaFixaRow({ id: 1, created_at: '2026-11-05T12:00:00.000Z', valor: 120, status: 'pago' }),
        contaFixaRow({ id: 2, created_at: '2026-12-05T12:00:00.000Z', valor: 120 }),
        contaFixaRow({ id: 3, created_at: '2027-01-05T12:00:00.000Z', valor: 120 }),
      ],
    });
  });

  it('edição em mês passado (mesAno < mesAtual) nunca replica para frente nem sobrescreve mês atual/futuros', async () => {
    const res = await atualizarRegistro({
      id: 1,
      tipo_registro: 'despesa_fixa',
      descricao: 'Internet Ajuste Histórico',
      valor: 115,
      conta_fixa: true,
      mes_ano: '2026-11',
      replicar_futuro: true,
    }, ctx);

    expect(res.status).toBe(200);
    expect(res.data.replicado_futuro).toBeUndefined();

    const rows = holder.db.rows('tb_despesas_fixas');
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.id === 1)).toMatchObject({ descricao: 'Internet Ajuste Histórico', valor: 115 });
    expect(rows.find((r) => r.id === 2)).toMatchObject({ descricao: 'Internet Fibra', valor: 120 });
    expect(rows.find((r) => r.id === 3)).toMatchObject({ descricao: 'Internet Fibra', valor: 120 });
  });

  it('edição no mês atual (2026-12) com replicar_futuro=true atualiza 2026-12 e futuros até 2027-12 sem alterar 2026-11', async () => {
    const res = await atualizarRegistro({
      id: 2,
      tipo_registro: 'despesa_fixa',
      descricao: 'Internet Fibra 1Gb',
      valor: 150,
      conta_fixa: true,
      mes_ano: '2026-12',
      replicar_futuro: true,
    }, ctx);

    expect(res.status).toBe(200);
    expect(res.data.replicado_futuro).toBe(true);

    const rows = holder.db.rows('tb_despesas_fixas');
    const nov = rows.find((r) => String(r.created_at).startsWith('2026-11'));
    const dez = rows.find((r) => String(r.created_at).startsWith('2026-12'));
    const jan = rows.find((r) => String(r.created_at).startsWith('2027-01'));
    const dez27 = rows.find((r) => String(r.created_at).startsWith('2027-12'));

    expect(nov).toMatchObject({ descricao: 'Internet Fibra', valor: 120, status: 'pago' });
    expect(dez).toMatchObject({ id: 2, descricao: 'Internet Fibra 1Gb', valor: 150 });
    expect(jan).toMatchObject({ id: 3, descricao: 'Internet Fibra 1Gb', valor: 150 });
    expect(dez27).toMatchObject({ descricao: 'Internet Fibra 1Gb', valor: 150, serie_id: 'serie-net' });
    expect(rows).toHaveLength(14);
  });

  it('usa o fuso America/Sao_Paulo via context.now para determinar o mês atual', async () => {
    // 2027-01-01T01:30:00Z ainda é 31/12/2026 22:30 em Brasília (mesAtual = 2026-12)
    const res = await atualizarRegistro({
      id: 2,
      tipo_registro: 'despesa_fixa',
      descricao: 'Internet Virada',
      valor: 155,
      conta_fixa: true,
      mes_ano: '2026-12',
      replicar_futuro: true,
    }, { userId: USER_ID, now: new Date('2027-01-01T01:30:00.000Z') });

    expect(res.status).toBe(200);
    expect(res.data.replicado_futuro).toBe(true);
    expect(holder.db.rows('tb_despesas_fixas').find((r) => r.id === 3).valor).toBe(155);
  });

  it('edição em mês futuro (2027-01) com replicar_futuro=true atualiza 2027-01 até 2028-12 sem alterar 2026-12', async () => {
    const res = await atualizarRegistro({
      id: 3,
      tipo_registro: 'despesa_fixa',
      descricao: 'Internet Fibra',
      valor: 165,
      conta_fixa: true,
      mes_ano: '2027-01',
      replicar_futuro: true,
    }, ctx);

    expect(res.status).toBe(200);
    expect(res.data.replicado_futuro).toBe(true);

    const rows = holder.db.rows('tb_despesas_fixas');
    expect(rows.find((r) => r.id === 1).valor).toBe(120);
    expect(rows.find((r) => r.id === 2).valor).toBe(120);
    expect(rows.find((r) => r.id === 3).valor).toBe(165);
    expect(rows.find((r) => String(r.created_at).startsWith('2028-12')).valor).toBe(165);
  });

  it('edição no mês atual com replicar_futuro=false altera apenas o mês atual', async () => {
    const res = await atualizarRegistro({
      id: 2,
      tipo_registro: 'despesa_fixa',
      descricao: 'Internet Promocional',
      valor: 99,
      conta_fixa: true,
      mes_ano: '2026-12',
      replicar_futuro: false,
    }, ctx);

    expect(res.status).toBe(200);
    expect(res.data.replicado_futuro).toBeUndefined();

    const rows = holder.db.rows('tb_despesas_fixas');
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.id === 1)).toMatchObject({ descricao: 'Internet Fibra', valor: 120 });
    expect(rows.find((r) => r.id === 2)).toMatchObject({ descricao: 'Internet Promocional', valor: 99 });
    expect(rows.find((r) => r.id === 3)).toMatchObject({ descricao: 'Internet Fibra', valor: 120 });
  });

  it('conta fixa legada sem serie_id atualiza mês futuro já materializado sem duplicar', async () => {
    holder.db = createFakePostgrest({
      tb_despesas_fixas: [
        contaFixaRow({ id: 10, serie_id: null, descricao: 'Condomínio', valor: 400, created_at: '2026-11-10T12:00:00.000Z' }),
        contaFixaRow({ id: 11, serie_id: null, descricao: 'Condomínio', valor: 400, created_at: '2026-12-10T12:00:00.000Z' }),
        contaFixaRow({ id: 12, serie_id: null, descricao: 'Condomínio', valor: 400, created_at: '2027-01-10T12:00:00.000Z' }),
      ],
    });

    const res = await atualizarRegistro({
      id: 11,
      tipo_registro: 'despesa_fixa',
      descricao: 'Condomínio Reajustado',
      valor: 450,
      conta_fixa: true,
      mes_ano: '2026-12',
      replicar_futuro: true,
    }, ctx);

    expect(res.status).toBe(200);
    const rows = holder.db.rows('tb_despesas_fixas');
    const nov = rows.find((r) => r.id === 10);
    const dez = rows.find((r) => r.id === 11);
    const janRows = rows.filter((r) => String(r.created_at).startsWith('2027-01'));

    expect(nov).toMatchObject({ descricao: 'Condomínio', valor: 400, serie_id: null });
    expect(dez).toMatchObject({ descricao: 'Condomínio Reajustado', valor: 450 });
    expect(dez.serie_id).toBeTruthy();
    expect(janRows).toHaveLength(1);
    expect(janRows[0]).toMatchObject({ id: 12, descricao: 'Condomínio Reajustado', valor: 450, serie_id: dez.serie_id });
  });

  it('criação de conta fixa no mês atual replica até ano+1; em mês passado cria apenas 1 mês', async () => {
    holder.db = createFakePostgrest({ tb_despesas_fixas: [] });
    const atual = await criarRegistro({
      tipo_registro: 'despesa_fixa',
      descricao: 'Academia',
      valor: 110,
      conta_fixa: true,
      mes_ano: '2026-12',
      replicar_futuro: true,
    }, ctx);
    expect(atual.status).toBe(201);
    expect(atual.data.replicado_futuro).toBe(true);
    expect(atual.data.meses_criados).toBe(13);

    const passado = await criarRegistro({
      tipo_registro: 'despesa_fixa',
      descricao: 'Academia Antiga',
      valor: 100,
      conta_fixa: true,
      mes_ano: '2026-11',
      replicar_futuro: true,
    }, ctx);
    expect(passado.status).toBe(201);
    expect(passado.data.replicado_futuro).toBe(false);
    expect(passado.data.meses_criados).toBe(1);
  });
});

describe('Edição de parcelas é estática (não propaga para parcelas futuras)', () => {
  beforeEach(() => {
    holder.db = createFakePostgrest({
      tb_despesas_fixas: [
        parcelaRow({ id: 21, parcela_atual: 1, parcela_total: 4, created_at: '2026-11-05T12:00:00.000Z', status: 'pago' }),
        parcelaRow({ id: 22, parcela_atual: 2, parcela_total: 4, created_at: '2026-12-05T12:00:00.000Z' }),
        parcelaRow({ id: 23, parcela_atual: 3, parcela_total: 4, created_at: '2027-01-05T12:00:00.000Z' }),
        parcelaRow({ id: 24, parcela_atual: 4, parcela_total: 4, created_at: '2027-02-05T12:00:00.000Z' }),
      ],
    });
  });

  it('editar parcela altera apenas a parcela editada mesmo se replicar_futuro=true vier no body', async () => {
    const res = await atualizarRegistro({
      id: 22,
      tipo_registro: 'despesa_fixa',
      descricao: 'Notebook (desconto)',
      valor: 420,
      conta_fixa: false,
      parcelas: true,
      parcela_atual: 2,
      parcela_total: 4,
      mes_ano: '2026-12',
      replicar_futuro: true,
    }, ctx);

    expect(res.status).toBe(200);
    expect(res.data.replicado_futuro).toBeUndefined();

    const rows = holder.db.rows('tb_despesas_fixas');
    expect(rows.find((r) => r.id === 21)).toMatchObject({ descricao: 'Notebook', valor: 500 });
    expect(rows.find((r) => r.id === 22)).toMatchObject({ descricao: 'Notebook (desconto)', valor: 420 });
    expect(rows.find((r) => r.id === 23)).toMatchObject({ descricao: 'Notebook', valor: 500 });
    expect(rows.find((r) => r.id === 24)).toMatchObject({ descricao: 'Notebook', valor: 500 });
  });
});
