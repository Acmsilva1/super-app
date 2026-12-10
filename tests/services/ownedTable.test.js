import { describe, expect, it } from 'vitest';
import { ownedTable, scopedRepository, ScopeError } from '../../lib/repository/ownedTable.js';
import { createFakePostgrest } from '../fixtures/fakePostgrest.js';

const ANA = '11111111-1111-4111-8111-111111111111';
const BETO = '22222222-2222-4222-8222-222222222222';

function seed() {
  return createFakePostgrest({
    tb_itens: [
      { id: 1, nome: 'da Ana', user_id: ANA },
      { id: 2, nome: 'do Beto', user_id: BETO },
    ],
  });
}

describe('ownedTable: filtro de dono obrigatório', () => {
  it('select só enxerga registros do ator', async () => {
    const db = seed();
    const { data } = await ownedTable(db.client, 'tb_itens', { actorId: BETO, ownerColumn: 'user_id' }).select('*');
    expect(data.map((r) => r.id)).toEqual([2]);
  });

  it('buscar o id de outro usuário não retorna nada', async () => {
    const db = seed();
    const { data } = await ownedTable(db.client, 'tb_itens', { actorId: BETO, ownerColumn: 'user_id' }).select('*').eq('id', 1).maybeSingle();
    expect(data).toBeNull();
  });

  it('update e delete no id de outro usuário não alteram o registro', async () => {
    const db = seed();
    const repo = ownedTable(db.client, 'tb_itens', { actorId: BETO, ownerColumn: 'user_id' });
    await repo.update({ nome: 'invadido' }).eq('id', 1);
    await repo.delete().eq('id', 1);
    expect(db.rows('tb_itens').find((r) => r.id === 1)).toMatchObject({ nome: 'da Ana', user_id: ANA });
  });

  it('insert sempre grava o dono do ator, mesmo se o corpo tentar outro', async () => {
    const db = seed();
    const repo = ownedTable(db.client, 'tb_itens', { actorId: BETO, ownerColumn: 'user_id' });
    await repo.insert({ nome: 'novo', user_id: ANA });
    await repo.upsert([{ nome: 'lote', user_id: ANA }]);
    const novos = db.rows('tb_itens').filter((r) => r.id > 2);
    expect(novos.every((r) => r.user_id === BETO)).toBe(true);
  });

  it('update de usuário comum não troca o dono', async () => {
    const db = seed();
    await ownedTable(db.client, 'tb_itens', { actorId: BETO, ownerColumn: 'user_id' }).update({ nome: 'x', user_id: ANA }).eq('id', 2);
    expect(db.rows('tb_itens').find((r) => r.id === 2)).toMatchObject({ nome: 'x', user_id: BETO });
  });

  it('admin vê tudo e preserva o dono informado', async () => {
    const db = seed();
    const repo = ownedTable(db.client, 'tb_itens', { actorId: ANA, isAdmin: true, ownerColumn: 'user_id' });
    const { data } = await repo.select('*');
    expect(data).toHaveLength(2);
    await repo.insert({ nome: 'para o Beto', user_id: BETO });
    expect(db.rows('tb_itens').at(-1).user_id).toBe(BETO);
  });

  it('isAdmin só vale com true literal', async () => {
    const db = seed();
    const { data } = await ownedTable(db.client, 'tb_itens', { actorId: BETO, isAdmin: 'true', ownerColumn: 'user_id' }).select('*');
    expect(data.map((r) => r.id)).toEqual([2]);
  });

  it('sem ator a consulta nem é montada (falha fechada)', () => {
    const db = seed();
    for (const actorId of [undefined, null, '', '   ', 123]) {
      expect(() => ownedTable(db.client, 'tb_itens', { actorId, ownerColumn: 'user_id' })).toThrow(ScopeError);
    }
    expect(db.calls).toHaveLength(0);
  });

  it('coluna de dono padrão é created_by e pode ser trocada por tabela', async () => {
    const db = createFakePostgrest({ tb_a: [{ id: 1, created_by: ANA }, { id: 2, created_by: BETO }] });
    const repo = scopedRepository(db.client, { actorId: ANA });
    expect((await repo.from('tb_a').select('*')).data.map((r) => r.id)).toEqual([1]);
    expect(repo.from('tb_a', { ownerColumn: 'user_id' }).scope.ownerColumn).toBe('user_id');
  });
});
