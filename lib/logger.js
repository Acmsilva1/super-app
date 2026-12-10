/**
 * Log estruturado em JSON (uma linha por evento) para stdout/stderr do container.
 * LGPD: nunca registrar corpo de requisição, query string, cabeçalhos de auth, e-mails,
 * CPF, telefones ou tokens. Textos livres passam por `scrubText` antes de sair.
 */

const MAX_TEXT = 500;
const MAX_STACK_LINES = 8;

const SCRUBBERS = [
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]'],
  [/\bBasic\s+[A-Za-z0-9+/=]{8,}/gi, 'Basic [redacted]'],
  [/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g, '[jwt]'],
  [/\b(?:sk|pk|rk|sb|ghp|gho|github_pat|xox[abpr])[_-][A-Za-z0-9_-]{10,}\b/g, '[secret]'],
  [/\b(?:rediss?|postgres(?:ql)?|https?):\/\/[^\s:@/]+:[^\s@/]+@/gi, '[url-with-credentials]@'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  [/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[cpf]'],
  [/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, '[cnpj]'],
  [/(?:\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}-?\d{4}\b/g, '[phone]'],
  [/([?&](?:token|access_token|refresh_token|apikey|api_key|key|password|senha|secret|code)=)[^&#\s]*/gi, '$1[redacted]'],
];

export function scrubText(value, max = MAX_TEXT) {
  let text = String(value ?? '');
  for (const [pattern, replacement] of SCRUBBERS) text = text.replace(pattern, replacement);
  text = text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ');
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Caminho sem query string; UUIDs e números longos viram marcadores para não vazar ids. */
export function sanitizeRoute(rawPath) {
  const pathOnly = String(rawPath || '').split('?')[0].split('#')[0];
  return pathOnly
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/\/\d{4,}(?=\/|$)/g, '/:n')
    .slice(0, 200);
}

export function serializeError(err) {
  if (!err || typeof err !== 'object') return { message: scrubText(err) };
  const stack = typeof err.stack === 'string'
    ? err.stack.split('\n').slice(1, MAX_STACK_LINES + 1).map((line) => scrubText(line.trim(), 300))
    : undefined;
  const out = { name: scrubText(err.name || 'Error', 80), message: scrubText(err.message) };
  if (err.code !== undefined) out.code = scrubText(err.code, 40);
  if (Number.isInteger(err.status)) out.status = err.status;
  if (stack?.length) out.stack = stack;
  return out;
}

const defaultSink = (level, line) => {
  if (level === 'error' || level === 'warn') process.stderr.write(`${line}\n`);
  else process.stdout.write(`${line}\n`);
};
let sink = defaultSink;

/** Apenas para testes. */
export function setLogSink(fn) {
  const previous = sink;
  sink = fn || defaultSink;
  return previous;
}

function write(level, msg, fields = {}) {
  if (sink === defaultSink && process.env.LOG_SILENT === 'true') return;
  const entry = { ts: new Date().toISOString(), level, msg: scrubText(msg, 200), ...fields };
  let line;
  try {
    line = JSON.stringify(entry);
  } catch {
    line = JSON.stringify({ ts: entry.ts, level, msg: entry.msg, note: 'unserializable_fields' });
  }
  try { sink(level, line); } catch { /* log nunca derruba a requisição */ }
}

export const logger = {
  info: (msg, fields) => write('info', msg, fields),
  warn: (msg, fields) => write('warn', msg, fields),
  error: (msg, fields) => write('error', msg, fields),
};
