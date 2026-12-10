/**
 * Utilitários HTTP compartilhados pelos handlers de /api/*.
 * Formato único de erro: { error: <mensagem para o usuário>, code: <identificador estável> }.
 */

export const DEFAULT_BODY_LIMIT_BYTES = Math.floor(4.5 * 1024 * 1024);

const DEFAULT_ERROR_CODES = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  405: 'method_not_allowed',
  409: 'conflict',
  410: 'gone',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
  422: 'unprocessable_entity',
  429: 'too_many_requests',
  500: 'internal_error',
  501: 'not_implemented',
  502: 'bad_gateway',
  503: 'service_unavailable',
  504: 'gateway_timeout',
};

export function errorCodeForStatus(status) {
  const n = Number(status);
  if (DEFAULT_ERROR_CODES[n]) return DEFAULT_ERROR_CODES[n];
  return n >= 500 ? 'internal_error' : 'request_error';
}

function withErrorCode(status, data) {
  if (Number(status) < 400 || !data || typeof data !== 'object' || Array.isArray(data)) return data;
  if (typeof data.error !== 'string' || data.code !== undefined) return data;
  return { ...data, code: errorCodeForStatus(status) };
}

/** Envia JSON sem cache. Respostas de erro com `error` ganham `code` se ainda não tiverem. */
export function json(res, status, data) {
  const body = withErrorCode(status, data);
  const code = Number(status) || 200;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const target = typeof res.status === 'function' ? res.status(code) || res : (res.statusCode = code, res);
  return target.end(JSON.stringify(body === undefined ? null : body));
}

export class HttpError extends Error {
  constructor(status, message, code) {
    super(String(message || 'Erro na requisicao.'));
    this.name = 'HttpError';
    this.status = Number(status) || 500;
    this.code = code || errorCodeForStatus(this.status);
    this.expose = this.status < 500;
  }
}

export function httpError(status, message, code) {
  return new HttpError(status, message, code);
}

export function isHttpError(err) {
  return err instanceof HttpError || (err && err.name === 'HttpError' && Number.isInteger(err.status));
}

export function sendError(res, err) {
  if (isHttpError(err)) {
    const message = err.expose ? err.message : 'Erro interno do servidor.';
    return json(res, err.status, { error: message, code: err.code });
  }
  return json(res, 500, { error: 'Erro interno do servidor.', code: 'internal_error' });
}

/**
 * Lê o corpo já parseado pelo Express (objeto) ou texto cru (JSON em string).
 * - Corpo acima de `maxBytes` gera HttpError 413.
 * - JSON inválido devolve `invalidValue` ({} por padrão; use null para tratar como 400 no chamador).
 */
export function readBody(req, { maxBytes = DEFAULT_BODY_LIMIT_BYTES, invalidValue = {} } = {}) {
  const declared = Number(req?.headers?.['content-length']);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw httpError(413, 'Conteudo muito grande.');
  }
  const body = req?.body;
  if (typeof body !== 'string') {
    if (body && typeof body === 'object' && !Number.isFinite(declared) && maxBytes < DEFAULT_BODY_LIMIT_BYTES) {
      if (Buffer.byteLength(JSON.stringify(body)) > maxBytes) throw httpError(413, 'Conteudo muito grande.');
    }
    return body || {};
  }
  if (Buffer.byteLength(body) > maxBytes) throw httpError(413, 'Conteudo muito grande.');
  const raw = body.trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return invalidValue;
  }
}
