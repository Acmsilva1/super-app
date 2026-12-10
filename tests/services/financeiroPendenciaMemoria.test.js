import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakePostgrest } from '../fixtures/fakePostgrest.js';
import { applyPendenciaMesMemory } from '../../lib/financeiro/domain.js';

const holder = vi.hoisted(() => ({ db: null }));
vi.mock('../../lib/supabase.js', () => ({
  get supabase() { return holder.db.client; },
}));

const { atualizarRegistro } = await import('../../lib/financeiro/service.js');

const ANA = '11111111-1111-4111-8111-111111111111';
const ctx = { userId: ANA };
const fixa = (extra) => ({
  descricao: 'Odonto', valor: 59.09, status: 'pendente', conta_fixa: true, user_id: ANA,
  created_at: '2026-12-01T12:00:00.000Z', ...extra,
});
const row = (id) => holder.db.rows('tb_despesas_fixas').find((r) => r.id === id);
const pagar = (id) => atualizarRegistro({ id, tipo_registro: 'despesa_fixa', status: 'pago' }, ctx);
const desmarcar = (id) => atualizarRegistro({ id, tipo_registro: 'despesa_fixa', status: 'pendente' }, ctx);

describe('Pago/Pendente devolve a pendência do mês (com a coluna pendente_mes_anterior)', () => {
  beforeEach(() => {
    holder.db = createFakePostgrest({
      tb_despesas_fixas: [
        fixa({ id: 1, pendente_mes: true, pendente_mes_anterior: null }),
        fixa({ id: 2, pendente_mes: false, pendente_mes_anterior: null }),
      ],
    });
  });

  it('com pendência: pagar limpa a marcação e desmarcar a devolve', async () => {
    const pago = await pagar(1);
    expect(pago.status).toBe(200);
    expect(row(1)).toMatchObject({ status: 'pago', pendente_mes: false, pendente_mes_anterior: true });

    const volta = await desmarcar(1);
    expect(volta.status).toBe(200);
    expect(volta.data).toMatchObject({ status: 'pendente', pendente_mes: true });
    expect(row(1)).toMatchObject({ status: 'pendente', pendente_mes: true, pendente_mes_anterior: null });
  });

  it('sem pendência: pagar e desmarcar volta sem pendência', async () => {
    await pagar(2);
    expect(row(2)).toMatchObject({ status: 'pago', pendente_mes: false, pendente_mes_anterior: false });
    await desmarcar(2);
    expect(row(2)).toMatchObject({ status: 'pendente', pendente_mes: false, pendente_mes_anterior: null });
  });

  it('pagar de novo uma fixa já paga não apaga a pendência guardada', async () => {
    await pagar(1);
    await pagar(1);
    expect(row(1).pendente_mes_anterior).toBe(true);
    await desmarcar(1);
    expect(row(1).pendente_mes).toBe(true);
  });

  it('marcar ou tirar a pendência à mão descarta a memória', async () => {
    await pagar(1);
    await atualizarRegistro({ id: 1, tipo_registro: 'despesa_fixa', pendente_mes: false, status: 'pendente' }, ctx);
    expect(row(1)).toMatchObject({ status: 'pendente', pendente_mes: false, pendente_mes_anterior: null });
  });
});

describe('Sem a migration aplicada (coluna ausente)', () => {
  beforeEach(() => {
    holder.db = createFakePostgrest({ tb_despesas_fixas: [fixa({ id: 3, pendente_mes: true })] });
  });

  it('segue funcionando e não grava a coluna inexistente', async () => {
    expect((await pagar(3)).status).toBe(200);
    expect(row(3)).toMatchObject({ status: 'pago', pendente_mes: false });
    expect('pendente_mes_anterior' in row(3)).toBe(false);
    expect((await desmarcar(3)).status).toBe(200);
    expect(row(3)).toMatchObject({ status: 'pendente', pendente_mes: false });
    expect('pendente_mes_anterior' in row(3)).toBe(false);
  });
});

describe('applyPendenciaMesMemory', () => {
  it('não mexe no payload sem a linha atual ou sem a coluna', () => {
    const payload = { status: 'pago', pendente_mes: false };
    expect(applyPendenciaMesMemory(payload, null)).toBe(payload);
    expect(applyPendenciaMesMemory(payload, { status: 'pendente', pendente_mes: true })).toBe(payload);
  });

  it('edição sem status não toca na memória', () => {
    const out = applyPendenciaMesMemory({ valor: 10 }, { status: 'pago', pendente_mes: false, pendente_mes_anterior: true });
    expect(out).toEqual({ valor: 10 });
  });
});
