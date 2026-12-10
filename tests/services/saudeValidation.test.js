import { describe, expect, it } from 'vitest';
import { parseId, slugify, dateInSaoPaulo, validateWaterGoalPayload, validateProfilePayload } from '../../lib/saude/validation.js';

describe('Saúde: camada de validação', () => {
  it('parseId aceita só inteiros positivos', () => {
    expect(parseId('7')).toBe(7);
    expect(parseId('0')).toBeFalsy();
    expect(parseId('abc')).toBeFalsy();
    expect(parseId('-3')).toBeFalsy();
  });

  it('slugify normaliza títulos', () => {
    expect(slugify('Dieta Low Carb Ação')).toMatch(/^[a-z0-9-]+$/);
  });

  it('data local de São Paulo', () => {
    expect(dateInSaoPaulo(new Date('2026-12-10T02:00:00Z'))).toBe('2026-12-09');
  });

  it('recusa meta de água inválida e perfil sem nome', () => {
    expect(validateWaterGoalPayload({ profile_id: 1, nome: 'x', meta_ml: -1 }).error).toBeTruthy();
    expect(validateProfilePayload({}).error).toBeTruthy();
  });
});
