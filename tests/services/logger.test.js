import { afterEach, describe, expect, it } from 'vitest';
import { logger, scrubText, sanitizeRoute, serializeError, setLogSink } from '../../lib/logger.js';

let restore;
afterEach(() => { if (restore) setLogSink(restore); restore = undefined; });

describe('lib/logger', () => {
  it('escreve uma linha JSON por evento com nível', () => {
    const lines = [];
    restore = setLogSink((level, line) => lines.push({ level, line }));
    logger.error('api_unhandled_error', { reqId: 'abc', status: 500 });
    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0].line);
    expect(entry).toMatchObject({ level: 'error', msg: 'api_unhandled_error', reqId: 'abc', status: 500 });
    expect(Date.parse(entry.ts)).not.toBeNaN();
  });

  it('remove dados pessoais e segredos (LGPD)', () => {
    const text = scrubText('falha para joao.silva@gmail.com cpf 123.456.789-09 tel (27) 99999-1234 Authorization: Bearer abc.def.ghi eyJhbGciOi.eyJzdWIiOi.c2lnbmF0dXJl redis://user:pass@host:6379 /x?token=segredo&ok=1');
    expect(text).not.toContain('joao.silva');
    expect(text).not.toContain('123.456.789-09');
    expect(text).not.toContain('99999-1234');
    expect(text).not.toContain('abc.def.ghi');
    expect(text).not.toContain('eyJhbGciOi');
    expect(text).not.toContain('user:pass');
    expect(text).not.toContain('segredo');
    expect(text).toContain('[email]');
    expect(text).toContain('ok=1');
  });

  it('trunca textos longos', () => {
    expect(scrubText('a'.repeat(2000)).length).toBeLessThanOrEqual(501);
  });

  it('rota sem query string e sem ids', () => {
    expect(sanitizeRoute('/api/financeiro/9b2c1f7e-1111-4222-8333-444455556666?mes=2026-12&email=a@b.com')).toBe('/api/financeiro/:id');
    expect(sanitizeRoute('/api/saude/123456')).toBe('/api/saude/:n');
  });

  it('serializa erro com stack curta e mensagem limpa', () => {
    const err = new Error('duplicate key for maria@x.com');
    err.code = '23505';
    const out = serializeError(err);
    expect(out.message).toBe('duplicate key for [email]');
    expect(out.code).toBe('23505');
    expect(out.stack.length).toBeLessThanOrEqual(8);
  });
});
