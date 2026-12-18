import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fromMock, authMock } = vi.hoisted(() => ({ fromMock: vi.fn(), authMock: vi.fn() }));

vi.mock('../../lib/supabase.js', () => ({ supabase: { from: fromMock } }));
vi.mock('../../lib/auth.js', () => ({ requireUser: authMock }));

import handler from '../../api/financeiro-narrativa.js';

function createApp() {
  const app = express();
  app.use(express.json());
  app.all('/api/financeiro-narrativa', async (req, res) => handler(req, res));
  return app;
}

function query({ data = [], error = null } = {}) {
  const result = Promise.resolve({ data, error });
  const b = {
    select: vi.fn(() => b), eq: vi.fn(() => b), gte: vi.fn(() => b), lte: vi.fn(() => b), or: vi.fn(() => b),
    insert: vi.fn(() => { throw new Error('escrita proibida'); }),
    update: vi.fn(() => { throw new Error('escrita proibida'); }),
    delete: vi.fn(() => { throw new Error('escrita proibida'); }),
    then: result.then.bind(result), catch: result.catch.bind(result),
  };
  return b;
}

function semSaldo(obj) {
  for (const [k, v] of Object.entries(obj || {})) {
    expect(k.toLowerCase()).not.toMatch(/saldo|liquido|sobra/);
    if (v && typeof v === 'object' && !Array.isArray(v)) semSaldo(v);
  }
}

describe('GET /api/financeiro-narrativa', () => {
  beforeEach(() => {
    fromMock.mockReset();
    authMock.mockReset();
    authMock.mockResolvedValue({ ok: true, user: { id: 'user-1' }, isAdmin: false });
  });

  it('responde 401 sem login e não consulta o banco', async () => {
    authMock.mockResolvedValue({ ok: false, status: 401, data: { error: 'Login obrigatorio' } });
    const res = await request(createApp()).get('/api/financeiro-narrativa?mes_ano=2026-12');
    expect(res.status).toBe(401);
    expect(fromMock).not.toHaveBeenCalled();
    expect(authMock).toHaveBeenCalledWith(expect.anything(), { appId: 'financeiro' });
  });

  it('responde 400 para mes_ano inválido', async () => {
    const res = await request(createApp()).get('/api/financeiro-narrativa?mes_ano=2026-13');
    expect(res.status).toBe(400);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('responde 405 fora de GET', async () => {
    const res = await request(createApp()).post('/api/financeiro-narrativa');
    expect(res.status).toBe(405);
  });

  it('devolve a narrativa do mês e do anterior, só leitura e sem saldo', async () => {
    const tabelas = [];
    fromMock.mockImplementation((table) => {
      tabelas.push(table);
      if (table === 'tb_financas') {
        return query({ data: [
          { descricao: 'Mercado', valor: 120, tipo: 'despesa', categoria: 'Alimentação', data_lancamento: '2026-12-04' },
          { descricao: 'Feira', valor: 60, tipo: 'despesa', categoria: 'Alimentação', data_lancamento: '2026-11-03' },
        ] });
      }
      return query({ data: [{ descricao: 'Luz', valor: 200, status: 'pendente', created_at: '2026-12-02T10:00:00Z' }] });
    });
    const res = await request(createApp()).get('/api/financeiro-narrativa?mes_ano=2026-12');
    expect(res.status).toBe(200);
    expect(res.body.mes_ano).toBe('2026-12');
    expect(res.body.mes_anterior).toBe('2026-11');
    expect(res.body.ritmo.atual_acumulado).toHaveLength(31);
    expect(res.body).toHaveProperty('headline');
    expect(['normal', 'atencao', 'critico']).toContain(res.body.status);
    expect(res.body.fixas_pendentes.quantidade).toBeGreaterThanOrEqual(1);
    expect(res.body).not.toHaveProperty('categorias');
    expect(Array.isArray(res.body.maiores_saidas)).toBe(true);
    expect(res.body.ritmo.projecao_acumulado).toHaveLength(31);
    expect(res.body.fixas).toHaveProperty('pagas_quantidade');
    expect(res.body.headline.split('\n')).toHaveLength(1);
    semSaldo(res.body);
    expect(JSON.stringify(res.body)).not.toMatch(/saldo/i);
    expect(new Set(tabelas)).toEqual(new Set(['tb_financas', 'tb_despesas_fixas']));
    expect(tabelas).toHaveLength(4);
  });

  it('responde 500 quando a leitura falha', async () => {
    fromMock.mockImplementation(() => query({ error: { message: 'falhou' } }));
    const res = await request(createApp()).get('/api/financeiro-narrativa?mes_ano=2026-12');
    expect(res.status).toBe(500);
  });
});

describe('GET /api/financeiro-narrativa em demonstração offline', () => {
  it('varia o mês anterior do mock para o comparativo aparecer, de forma determinística', async () => {
    const antes = process.env.OFFLINE_DEV;
    process.env.OFFLINE_DEV = 'true';
    try {
      const a = await request(createApp()).get('/api/financeiro-narrativa?mes_ano=2026-12');
      const b = await request(createApp()).get('/api/financeiro-narrativa?mes_ano=2026-12');
      expect(a.status).toBe(200);
      expect(a.body.ritmo.anterior_acumulado).toEqual(b.body.ritmo.anterior_acumulado);
      expect(a.body.totais.anterior.variadas).not.toBe(a.body.totais.variadas);
      expect(a.body).not.toHaveProperty('categorias');
      expect(JSON.stringify(a.body)).not.toMatch(/saldo/i);
    } finally {
      if (antes === undefined) delete process.env.OFFLINE_DEV; else process.env.OFFLINE_DEV = antes;
    }
  });

  it('devolve as 3 camadas distintas na demonstração offline', async () => {
    process.env.OFFLINE_DEV = 'true';
    try {
      const res = await request(createApp()).get('/api/financeiro-narrativa?mes_ano=2026-12');
      expect(res.status).toBe(200);
      const c = res.body.camadas;
      expect(Object.keys(c).sort()).toEqual(['fixas', 'pix_debito', 'receitas']);
      expect(c.fixas.barras.atual).not.toEqual(c.fixas.barras.anterior);
      for (const k of ['fixas', 'receitas']) expect(Array.isArray(c[k].ritmo.atual_acumulado)).toBe(true);
      expect(c.fixas.ritmo.atual_acumulado[17]).not.toBe(c.fixas.ritmo.anterior_acumulado[17]);
      // Curva de fixas sobe em degraus ao longo do mês, não tudo no dia 1.
      const fx = c.fixas.ritmo.atual_acumulado;
      expect(new Set(fx.slice(0, 18)).size).toBeGreaterThan(2);
      expect(c.receitas.ritmo.atual_acumulado[17]).not.toBe(c.receitas.ritmo.anterior_acumulado[17]);
      expect(res.body.ritmo.atual_acumulado[17]).not.toBe(res.body.ritmo.anterior_acumulado[17]);
    } finally {
      delete process.env.OFFLINE_DEV;
    }
  });
});
