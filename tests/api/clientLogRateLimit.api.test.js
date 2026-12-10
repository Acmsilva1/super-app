import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const enforceRequestLimit = vi.fn(async (_req, res, opts) => {
  if (opts.action !== 'client-log') return true;
  res.statusCode = 429;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: 'Muitas tentativas. Aguarde antes de tentar novamente.' }));
  return false;
});

vi.mock('../../lib/actionRateLimit.js', () => ({
  enforceRequestLimit,
  pingRateLimitRedis: async () => 'PONG',
  consumeActionLimit: async () => true,
}));

const { createApp } = await import('../../server.js');

describe('POST /api/log rate limit', () => {
  it('usa limite dedicado de 30 por minuto e responde 429 ao estourar', async () => {
    const res = await request(createApp()).post('/api/log').send({ message: 'x' });
    expect(res.status).toBe(429);
    expect(enforceRequestLimit).toHaveBeenCalledWith(expect.anything(), expect.anything(), { action: 'client-log', limit: 30, windowSeconds: 60 });
  });
});
