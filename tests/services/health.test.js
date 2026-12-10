import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkDatabase, checkRedis, runReadinessChecks, createReadinessProbe, DB_CHECK_TIMEOUT_MS, REDIS_CHECK_TIMEOUT_MS,
} from '../../lib/health.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function fakeClient(result, { delayMs = 0 } = {}) {
  const query = {
    select() { return query; },
    limit() { return query; },
    abortSignal() { return query; },
    then(resolve, reject) {
      return new Promise((r) => setTimeout(r, delayMs)).then(() => result).then(resolve, reject);
    },
  };
  return { from: vi.fn(() => query) };
}

describe('readiness: banco', () => {
  it('ok quando a consulta leve responde', async () => {
    const client = fakeClient({ error: null, status: 200 });
    expect(await checkDatabase({ getClient: () => client })).toBe('ok');
    expect(client.from).toHaveBeenCalledWith('app_user_roles');
  });

  it('tabela ausente ainda prova que o banco responde', async () => {
    expect(await checkDatabase({ getClient: () => fakeClient({ error: { code: 'PGRST205' }, status: 404 }) })).toBe('ok');
  });

  it('falha com erro de autenticação ou servidor', async () => {
    expect(await checkDatabase({ getClient: () => fakeClient({ error: { code: 'PGRST301' }, status: 401 }) })).toBe('fail');
    expect(await checkDatabase({ getClient: () => fakeClient({ error: { message: 'fetch failed' }, status: 0 }) })).toBe('fail');
  });

  it('respeita o timeout curto', async () => {
    await expect(checkDatabase({ timeoutMs: 20, getClient: () => fakeClient({ error: null }, { delayMs: 500 }) })).rejects.toThrow(/timeout/);
  });
});

describe('readiness: redis', () => {
  const env = { RATE_LIMIT_BACKEND: 'redis', REDIS_URL: 'redis://rate-limit:6379' };
  it('ok com PONG', async () => {
    expect(await checkRedis({ env, ping: async () => 'PONG' })).toBe('ok');
  });
  it('skipped quando o backend não é redis', async () => {
    expect(await checkRedis({ env: { RATE_LIMIT_BACKEND: 'postgres' }, ping: async () => 'PONG' })).toBe('skipped');
  });
  it('timeout vira falha', async () => {
    await expect(checkRedis({ env, timeoutMs: 20, ping: () => new Promise(() => {}) })).rejects.toThrow(/timeout/);
  });
});

describe('runReadinessChecks', () => {
  it('agrega e marca falha sem vazar detalhes', async () => {
    const result = await runReadinessChecks({
      checkDatabase: async () => 'ok',
      checkRedis: async () => { throw new Error('ECONNREFUSED redis://user:pass@x'); },
    });
    expect(result).toEqual({ ok: false, checks: { db: 'ok', redis: 'fail' } });
  });

  it('skipped conta como pronto', async () => {
    const result = await runReadinessChecks({ checkDatabase: async () => 'ok', checkRedis: async () => 'skipped' });
    expect(result.ok).toBe(true);
  });

  it('probe guarda o resultado em cache por alguns segundos', async () => {
    let t = 0;
    const run = vi.fn(async () => ({ ok: true, checks: {} }));
    const probe = createReadinessProbe({ cacheMs: 5000, now: () => t, run });
    await probe(); await probe();
    expect(run).toHaveBeenCalledTimes(1);
    t = 6000;
    await probe();
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe('readiness: timeouts', () => {
  it('banco tolera 5 s e redis segue curto', () => {
    expect(DB_CHECK_TIMEOUT_MS).toBe(5000);
    expect(REDIS_CHECK_TIMEOUT_MS).toBe(2000);
  });

  it('banco lento (3 s) não vira timeout com o padrão', async () => {
    vi.useFakeTimers();
    try {
      const pending = checkDatabase({ getClient: () => fakeClient({ error: null }, { delayMs: 3000 }) });
      await vi.advanceTimersByTimeAsync(3000);
      expect(await pending).toBe('ok');
    } finally {
      vi.useRealTimers();
    }
  });

  it('banco travado estoura só depois de 5 s', async () => {
    vi.useFakeTimers();
    try {
      const pending = checkDatabase({ getClient: () => fakeClient({ error: null }, { delayMs: 60_000 }) });
      const outcome = pending.then(() => 'resolved', (err) => err.message);
      await vi.advanceTimersByTimeAsync(DB_CHECK_TIMEOUT_MS - 100);
      let settled = false;
      outcome.then(() => { settled = true; });
      await Promise.resolve();
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1000);
      expect(await outcome).toMatch(/db_timeout/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('timeout do HEALTHCHECK do container é maior que o check do banco', () => {
    const minSeconds = Math.ceil(DB_CHECK_TIMEOUT_MS / 1000) + 1;
    const dockerfile = readFileSync(resolve(root, 'Dockerfile'), 'utf8');
    const dockerTimeout = Number(dockerfile.match(/HEALTHCHECK[^\n]*--timeout=(\d+)s/)[1]);
    expect(dockerTimeout).toBeGreaterThanOrEqual(minSeconds);
    const compose = readFileSync(resolve(root, 'docker-compose.yml'), 'utf8');
    const block = compose.match(/readyz"\][\s\S]*?timeout:\s*(\d+)s/);
    expect(Number(block[1])).toBeGreaterThanOrEqual(minSeconds);
  });
});
