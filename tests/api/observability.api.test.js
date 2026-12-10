import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server.js';
import { setLogSink } from '../../lib/logger.js';

vi.mock('../../api/webauthn.js', () => ({
  default: async (req) => {
    if (req.query.boom === 'http') {
      const { httpError } = await import('../../lib/http.js');
      throw httpError(409, 'Conflito de teste.');
    }
    throw new Error('falha com email ana@exemplo.com e token Bearer abc123');
  },
}));

function captureLogs() {
  const lines = [];
  const previous = setLogSink((level, line) => lines.push(JSON.parse(line)));
  return { lines, restore: () => setLogSink(previous) };
}

let logs;
afterEach(() => { logs?.restore(); logs = undefined; });

describe('observabilidade do servidor', () => {
  it('/healthz é liveness e não toca em dependências', async () => {
    const readinessProbe = vi.fn();
    const res = await request(createApp({ readinessProbe })).get('/healthz');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(readinessProbe).not.toHaveBeenCalled();
  });

  it('/readyz responde 200 quando banco e redis estão ok', async () => {
    const app = createApp({ readinessProbe: async () => ({ ok: true, checks: { db: 'ok', redis: 'ok' } }) });
    const res = await request(app).get('/readyz');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, checks: { db: 'ok', redis: 'ok' } });
  });

  it('/readyz responde 503 quando alguma dependência falha', async () => {
    logs = captureLogs();
    const app = createApp({ readinessProbe: async () => ({ ok: false, checks: { db: 'fail', redis: 'ok' } }) });
    const res = await request(app).get('/readyz');
    expect(res.status).toBe(503);
    expect(res.body.checks.db).toBe('fail');
    expect(logs.lines.some((l) => l.msg === 'request' && l.route === '/readyz' && l.status === 503)).toBe(true);
  });

  it('gera X-Request-Id e registra rota, status e duração sem query string', async () => {
    logs = captureLogs();
    const res = await request(createApp()).get('/api/inexistente?email=ana@exemplo.com');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Rota de API nao encontrada.', code: 'not_found' });
    const reqId = res.headers['x-request-id'];
    expect(reqId).toMatch(/^[0-9a-f-]{36}$/);
    const entry = logs.lines.find((l) => l.msg === 'request');
    expect(entry).toMatchObject({ reqId, method: 'GET', route: '/api/inexistente', status: 404, level: 'warn' });
    expect(typeof entry.durationMs).toBe('number');
    expect(JSON.stringify(logs.lines)).not.toContain('ana@exemplo.com');
  });

  it('reaproveita X-Request-Id válido e ignora inválido', async () => {
    const ok = await request(createApp()).get('/healthz').set('X-Request-Id', 'proxy-abc-12345');
    expect(ok.headers['x-request-id']).toBe('proxy-abc-12345');
    const bad = await request(createApp()).get('/healthz').set('X-Request-Id', 'x y<script>');
    expect(bad.headers['x-request-id']).not.toBe('x y<script>');
  });

  it('erro não tratado vira 500 genérico e log JSON sem dados pessoais', async () => {
    logs = captureLogs();
    const res = await request(createApp()).get('/api/webauthn');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Erro interno do servidor.', code: 'internal_error' });
    const entry = logs.lines.find((l) => l.msg === 'api_unhandled_error');
    expect(entry).toMatchObject({ level: 'error', route: '/api/webauthn', reqId: res.headers['x-request-id'] });
    expect(entry.err.message).toContain('[email]');
    const all = JSON.stringify(logs.lines);
    expect(all).not.toContain('ana@exemplo.com');
    expect(all).not.toContain('abc123');
  });

  it('HttpError 4xx lançado no handler usa o formato {error, code}', async () => {
    const res = await request(createApp()).get('/api/webauthn?boom=http');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'Conflito de teste.', code: 'conflict' });
  });
});

describe('POST /api/log (erros do navegador)', () => {
  it('aceita o relatório, responde 204 e registra campos limpos', async () => {
    logs = captureLogs();
    const res = await request(createApp()).post('/api/log').send({
      message: 'TypeError: x is undefined (usuario ana@exemplo.com)',
      stack: 'TypeError: x\n    at render (https://app/index.html:10:5)\n'.repeat(20),
      url: 'https://super-app-go.duckdns.org/financeiro?token=abc&mes=2026-12',
      userAgent: 'Mozilla/5.0 Teste',
      source: 'error',
      line: 10,
      column: 5,
      release: 'b427d4a',
    });
    expect(res.status).toBe(204);
    const entry = logs.lines.find((l) => l.msg === 'client_error');
    expect(entry.client).toMatchObject({ source: 'error', url: '/financeiro', userAgent: 'Mozilla/5.0 Teste', line: 10, column: 5, release: 'b427d4a' });
    expect(entry.client.message).toContain('[email]');
    expect(entry.client.stack.length).toBeLessThanOrEqual(10);
    expect(JSON.stringify(entry)).not.toContain('token=abc');
  });

  it('aceita text/plain (navigator.sendBeacon)', async () => {
    const res = await request(createApp()).post('/api/log').set('Content-Type', 'text/plain').send(JSON.stringify({ message: 'falhou' }));
    expect(res.status).toBe(204);
  });

  it('recusa relatório sem mensagem', async () => {
    const res = await request(createApp()).post('/api/log').send({ stack: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('invalid_report');
  });

  it('recusa corpo acima de 16 KB', async () => {
    const res = await request(createApp()).post('/api/log').send({ message: 'x'.repeat(20000) });
    expect(res.status).toBe(413);
    expect(res.body.code).toBe('payload_too_large');
  });
});
