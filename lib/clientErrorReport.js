/**
 * POST /api/log: recebe relatórios de erro do navegador e só registra no log estruturado.
 * Nada é gravado em banco. Campos são truncados e passam pelo scrub de dados pessoais.
 */
import { json, readBody, isHttpError, sendError } from './http.js';
import { enforceRequestLimit } from './actionRateLimit.js';
import { logger, scrubText, sanitizeRoute } from './logger.js';

export const CLIENT_LOG_MAX_BYTES = 16 * 1024;
export const CLIENT_LOG_LIMIT_PER_MINUTE = 30;
const SOURCES = new Set(['error', 'unhandledrejection', 'manual']);

function urlPath(value) {
  const raw = String(value || '').trim();
  if (!raw) return undefined;
  try {
    return sanitizeRoute(new URL(raw, 'http://local').pathname);
  } catch {
    return undefined;
  }
}

function intOrUndefined(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n < 10_000_000 ? n : undefined;
}

export function normalizeClientReport(body, headers = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const message = scrubText(body.message, 500).trim();
  if (!message) return null;
  const stack = typeof body.stack === 'string'
    ? body.stack.split('\n').slice(0, 10).map((line) => scrubText(line.trim(), 300)).filter(Boolean)
    : undefined;
  const source = SOURCES.has(body.source) ? body.source : 'error';
  const report = {
    source,
    message,
    url: urlPath(body.url),
    userAgent: scrubText(body.userAgent || headers['user-agent'] || '', 300) || undefined,
    line: intOrUndefined(body.line),
    column: intOrUndefined(body.column),
    release: body.release ? scrubText(body.release, 60) : undefined,
  };
  if (stack?.length) report.stack = stack;
  return report;
}

export async function handleClientLog(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return json(res, 405, { error: 'Method Not Allowed' });
  }
  if (!await enforceRequestLimit(req, res, { action: 'client-log', limit: CLIENT_LOG_LIMIT_PER_MINUTE, windowSeconds: 60 })) return undefined;
  let body;
  try {
    body = readBody(req, { maxBytes: CLIENT_LOG_MAX_BYTES, invalidValue: null });
  } catch (err) {
    if (isHttpError(err)) return sendError(res, err);
    throw err;
  }
  const report = normalizeClientReport(body, req.headers);
  if (!report) return json(res, 400, { error: 'Relatorio de erro invalido.', code: 'invalid_report' });
  logger.warn('client_error', { reqId: req.id, client: report });
  res.statusCode = 204;
  return res.end();
}
