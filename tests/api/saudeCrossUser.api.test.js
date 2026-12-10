import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createFakePostgrest } from '../fixtures/fakePostgrest.js';
import { setSaudeClientForTests, createSaudeRepository } from '../../lib/saude/repository.js';
import * as service from '../../lib/saude/service.js';

const ANA = '11111111-1111-4111-8111-111111111111';
const BETO = '22222222-2222-4222-8222-222222222222';
let db;
let previousEnv;

beforeAll(() => {
  previousEnv = process.env.NODE_ENV;
  // Força o caminho do banco (em NODE_ENV=test o módulo usa memória).
  process.env.NODE_ENV = 'development';
});
afterAll(() => {
  process.env.NODE_ENV = previousEnv;
  setSaudeClientForTests(null);
});

beforeEach(() => {
  db = createFakePostgrest({
    tb_saude_perfis: [
      { id: 1, nome: 'Ana', peso_kg: 60, altura_cm: 165, created_by: ANA, created_at: '2026-01-01' },
      { id: 2, nome: 'Beto', peso_kg: 80, altura_cm: 180, created_by: BETO, created_at: '2026-01-02' },
    ],
    tb_saude_perfil_medidas: [
      { id: 11, perfil_id: 1, peso_kg: 60, altura_cm: 165, created_by: ANA, registrado_em: '2026-01-01' },
      { id: 22, perfil_id: 2, peso_kg: 80, altura_cm: 180, created_by: BETO, registrado_em: '2026-01-02' },
    ],
    tb_saude_dietas: [
      { id: 100, titulo: 'dieta da Ana', perfil_id: 1, created_by: ANA, created_at: '2026-01-01' },
      { id: 200, titulo: 'dieta do Beto', perfil_id: 2, created_by: BETO, created_at: '2026-01-02' },
      { id: 300, titulo: 'modelo compartilhado', perfil_id: null, created_by: null, created_at: '2026-01-03' },
    ],
    tb_saude_agua_metas: [{ id: 5, perfil_id: 1, nome: 'Ana', meta_ml: 2000, created_by: ANA }],
    tb_saude_agua_logs: [],
    tb_saude_alimentos: [],
  });
  setSaudeClientForTests(db.client);
});

describe('Saúde: um usuário não acessa dados de outro', () => {
  it('lista só os perfis do próprio usuário', async () => {
    const result = await service.loadProfiles(BETO, false);
    expect(result.rows.map((r) => r.nome)).toEqual(['Beto']);
    expect(JSON.stringify(result.rows)).not.toContain(ANA);
  });

  it('não encontra o perfil de outro usuário pelo id', async () => {
    expect(await service.requireSaudeProfileForWater(BETO, 1, false)).toEqual({ notFound: true });
  });

  it('não exclui nem edita o perfil de outro usuário', async () => {
    expect(await service.deleteProfile(1, BETO, false)).toEqual({ notFound: true });
    expect(await service.updateProfile(1, { nome: 'invadido' }, BETO, false)).toEqual({ notFound: true });
    expect(db.rows('tb_saude_perfis').find((r) => r.id === 1)).toMatchObject({ nome: 'Ana', created_by: ANA });
  });

  it('não mexe na medição de outro usuário', async () => {
    expect(await service.deleteProfileMeasurement(11, BETO, false)).toEqual({ notFound: true });
    expect(db.rows('tb_saude_perfil_medidas').some((r) => r.id === 11)).toBe(true);
  });

  it('não grava meta de água no perfil de outro usuário', async () => {
    const result = await service.saveWaterGoal({ profile_id: 1, nome: 'x', meta_ml: 9999 }, BETO, false);
    expect(result).toEqual({ notFound: true });
    expect(db.rows('tb_saude_agua_metas').find((r) => r.perfil_id === 1).meta_ml).toBe(2000);
  });

  it('dietas: vê as próprias e as compartilhadas, nunca as de outro; não exclui a de outro', async () => {
    const result = await service.loadDiets(BETO, null, false);
    expect(result.rows.map((r) => r.titulo).sort()).toEqual(['dieta do Beto', 'modelo compartilhado']);
    expect(await service.deleteDiet(100, BETO, false)).toEqual({ notFound: true });
    expect(await service.setDietAlert(100, true, BETO, false)).toEqual({ notFound: true });
    expect(db.rows('tb_saude_dietas').some((r) => r.id === 100)).toBe(true);
  });

  it('o próprio dono continua conseguindo excluir', async () => {
    expect(await service.deleteDiet(200, BETO, false)).toEqual({ storage: 'supabase' });
  });

  it('admin mantém a visão master de todos os perfis', async () => {
    const result = await service.loadProfiles(ANA, true);
    expect(result.rows).toHaveLength(2);
  });
});

describe('Saúde: repositório', () => {
  it('catálogo só abre tabelas compartilhadas', () => {
    const repo = createSaudeRepository(db.client);
    expect(() => repo.catalog('tb_saude_alimentos')).not.toThrow();
    expect(() => repo.catalog('tb_saude_perfis')).toThrow(/not_allowed/);
    expect(() => repo.parentLookup('tb_saude_dietas')).toThrow(/not_allowed/);
  });

  it('tabela com dono exige ator', () => {
    const repo = createSaudeRepository(db.client);
    expect(() => repo.owned('tb_saude_perfis', '')).toThrow('scope_actor_required');
    expect(() => repo.ownedOrShared('tb_saude_dietas', undefined)).toThrow('scope_actor_required');
  });
});
