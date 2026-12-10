import { describe, expect, it } from 'vitest';
import { json, httpError, readBody, sendError, errorCodeForStatus, isHttpError } from '../../lib/http.js';

function fakeRes() {
  return {
    headers: {}, code: 0, raw: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.code = c; return this; },
    end(t) { this.raw = t; return this; },
    get body() { return JSON.parse(this.raw); },
  };
}

describe('lib/http json()', () => {
  it('mantém o corpo de sucesso intacto e sem cache', () => {
    const res = fakeRes();
    json(res, 200, { ok: true, itens: [1] });
    expect(res.code).toBe(200);
    expect(res.body).toEqual({ ok: true, itens: [1] });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-type']).toContain('application/json');
  });

  it('erros ganham code estável sem perder a mensagem existente', () => {
    const res = fakeRes();
    json(res, 404, { error: 'Registro nao encontrado.' });
    expect(res.body).toEqual({ error: 'Registro nao encontrado.', code: 'not_found' });
  });

  it('não sobrescreve code já definido nem mexe em arrays', () => {
    const a = fakeRes();
    json(a, 400, { error: 'x', code: 'campo_obrigatorio' });
    expect(a.body.code).toBe('campo_obrigatorio');
    const b = fakeRes();
    json(b, 400, [1, 2]);
    expect(b.body).toEqual([1, 2]);
  });

  it('funciona com res sem status() (Node puro)', () => {
    const res = { statusCode: 0, setHeader() {}, end(t) { this.raw = t; } };
    json(res, 201, { id: 1 });
    expect(res.statusCode).toBe(201);
    expect(JSON.parse(res.raw)).toEqual({ id: 1 });
  });
});

describe('lib/http httpError/sendError', () => {
  it('expõe mensagem de erro 4xx e esconde 5xx', () => {
    const a = fakeRes();
    sendError(a, httpError(422, 'Valor invalido.'));
    expect(a.code).toBe(422);
    expect(a.body).toEqual({ error: 'Valor invalido.', code: 'unprocessable_entity' });
    const b = fakeRes();
    sendError(b, httpError(500, 'detalhe interno com segredo'));
    expect(b.body).toEqual({ error: 'Erro interno do servidor.', code: 'internal_error' });
    const c = fakeRes();
    sendError(c, new Error('boom'));
    expect(c.code).toBe(500);
  });

  it('códigos padrão', () => {
    expect(errorCodeForStatus(429)).toBe('too_many_requests');
    expect(errorCodeForStatus(418)).toBe('request_error');
    expect(isHttpError(httpError(400, 'x'))).toBe(true);
    expect(isHttpError(new Error('x'))).toBe(false);
  });
});

describe('lib/http readBody', () => {
  it('aceita objeto já parseado, string JSON e vazio', () => {
    expect(readBody({ body: { a: 1 }, headers: {} })).toEqual({ a: 1 });
    expect(readBody({ body: '{"a":2}', headers: {} })).toEqual({ a: 2 });
    expect(readBody({ body: '   ', headers: {} })).toEqual({});
    expect(readBody({ headers: {} })).toEqual({});
  });

  it('JSON inválido devolve o valor configurado', () => {
    expect(readBody({ body: '{x', headers: {} })).toEqual({});
    expect(readBody({ body: '{x', headers: {} }, { invalidValue: null })).toBeNull();
  });

  it('recusa corpo acima do limite com 413', () => {
    expect(() => readBody({ body: 'x'.repeat(50), headers: {} }, { maxBytes: 10 })).toThrow(/grande/);
    try {
      readBody({ body: {}, headers: { 'content-length': '999999' } }, { maxBytes: 1000 });
    } catch (err) {
      expect(err.status).toBe(413);
      expect(err.code).toBe('payload_too_large');
    }
    expect(() => readBody({ body: { big: 'y'.repeat(100) }, headers: {} }, { maxBytes: 20 })).toThrow();
  });
});
