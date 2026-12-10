/**
 * Envia erros de JavaScript do navegador para POST /api/log (sendBeacon).
 * Carregado como script clássico no <head>, antes do app, para pegar também
 * erros de inicialização.
 *
 * Proteções no cliente: mesmo erro só é enviado uma vez por página, no máximo
 * MAX_PER_MINUTE envios por minuto e MAX_PER_PAGE por carregamento.
 */
(function errorReporter(global) {
  'use strict';

  const ENDPOINT = '/api/log';
  const MAX_MESSAGE = 500;
  const MAX_STACK_LINES = 10;
  const MAX_USER_AGENT = 300;
  const MAX_PER_MINUTE = 5;
  const MAX_PER_PAGE = 20;
  const SOURCES = new Set(['error', 'unhandledrejection', 'manual']);

  function truncate(value, max) {
    const text = String(value ?? '');
    return text.length > max ? text.slice(0, max) : text;
  }

  function trimStack(stack) {
    if (!stack) return undefined;
    return String(stack).split('\n').slice(0, MAX_STACK_LINES).join('\n');
  }

  function toInt(value) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : undefined;
  }

  /** Monta o corpo no formato aceito pelo /api/log. Retorna null se não houver mensagem. */
  function buildReport(input, env) {
    const message = truncate(String(input?.message ?? '').trim(), MAX_MESSAGE);
    if (!message) return null;
    const report = {
      message,
      source: SOURCES.has(input?.source) ? input.source : 'manual',
      url: env.path,
      userAgent: truncate(env.userAgent, MAX_USER_AGENT),
    };
    const stack = trimStack(input?.stack);
    if (stack) report.stack = stack;
    const line = toInt(input?.line);
    const column = toInt(input?.column);
    if (line !== undefined) report.line = line;
    if (column !== undefined) report.column = column;
    if (env.release) report.release = truncate(env.release, 100);
    return report;
  }

  function describeReason(reason) {
    // Duck typing: erros de outro frame/realm não passam em `instanceof Error`.
    if (reason && typeof reason === 'object' && typeof reason.message === 'string' && typeof reason.name === 'string') {
      return { message: `${reason.name}: ${reason.message}`, stack: reason.stack };
    }
    if (typeof reason === 'string') return { message: reason };
    try {
      return { message: JSON.stringify(reason) };
    } catch (_err) {
      return { message: String(reason) };
    }
  }

  function createReporter(options) {
    const send = options.send;
    const now = options.now || (() => Date.now());
    const getEnv = options.getEnv;
    const seen = new Set();
    let sentTimes = [];
    let sentTotal = 0;

    function report(input) {
      try {
        const payload = buildReport(input, getEnv());
        if (!payload) return false;
        const key = `${payload.source}|${payload.message}|${payload.line ?? ''}|${payload.column ?? ''}`;
        if (seen.has(key)) return false;
        const t = now();
        sentTimes = sentTimes.filter((at) => t - at < 60000);
        if (sentTimes.length >= MAX_PER_MINUTE || sentTotal >= MAX_PER_PAGE) return false;
        seen.add(key);
        sentTimes.push(t);
        sentTotal += 1;
        send(JSON.stringify(payload));
        return true;
      } catch (_err) {
        return false;
      }
    }

    return {
      report,
      onError(event) {
        // Falha de carregamento de <img>/<script> chega com target != window: ignora.
        if (event && event.target && event.target !== global && !event.error && !event.message) return false;
        const err = event?.error;
        return report({
          message: event?.message || (err && err.message) || 'Erro desconhecido',
          stack: err && err.stack,
          line: event?.lineno,
          column: event?.colno,
          source: 'error',
        });
      },
      onRejection(event) {
        const info = describeReason(event?.reason);
        return report({ ...info, source: 'unhandledrejection' });
      },
    };
  }

  function beacon(body) {
    try {
      const nav = global.navigator;
      if (nav && typeof nav.sendBeacon === 'function') {
        const blob = new Blob([body], { type: 'text/plain;charset=UTF-8' });
        if (nav.sendBeacon(ENDPOINT, blob)) return;
      }
      if (typeof global.fetch === 'function') {
        global.fetch(ENDPOINT, { method: 'POST', body, keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'text/plain;charset=UTF-8' } }).catch(() => {});
      }
    } catch (_err) {
      /* nunca deixa o reporter gerar outro erro */
    }
  }

  const api = { createReporter, buildReport, describeReason };
  global.SuperAppErrorReporter = api;

  if (typeof global.addEventListener !== 'function' || global.__superappErrorReporterInstalled) return;
  global.__superappErrorReporterInstalled = true;
  const reporter = createReporter({
    send: beacon,
    getEnv: () => ({
      path: global.location ? global.location.pathname : '/',
      userAgent: global.navigator ? global.navigator.userAgent : '',
      release: global.__superappRelease || '',
    }),
  });
  global.addEventListener('error', (event) => reporter.onError(event), true);
  global.addEventListener('unhandledrejection', (event) => reporter.onRejection(event));
  global.reportClientError = (message, extra) => reporter.report({ ...(extra || {}), message, source: 'manual' });
}(typeof window !== 'undefined' ? window : globalThis));
