import express from 'express';
import compression from 'compression';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setSecurityHeaders } from './lib/securityHeaders.js';
import { enforceRequestLimit } from './lib/actionRateLimit.js';
import { createReadinessProbe } from './lib/health.js';
import { logger, sanitizeRoute, serializeError } from './lib/logger.js';
import { json, isHttpError, sendError } from './lib/http.js';
import { handleClientLog } from './lib/clientErrorReport.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadEnvFile(fileName) {
  const envPath = path.join(__dirname, fileName);
  if (!fs.existsSync(envPath)) return;
  const envContent = fs.readFileSync(envPath, 'utf8');
  for (const line of envContent.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const [key, ...vals] = trimmed.split('=');
    if (key && vals.length) {
      process.env[key.trim()] ||= vals.join('=').trim();
    }
  }
}

const PUBLIC_ROOT_FILES = new Set(['index.html', 'offline.html', 'sw.js', 'manifest.json', 'app-version.json']);
const PUBLIC_DIRS = ['styles', 'features', 'components', 'backgrounds'];
/** Saída do `vite build` (bundles com hash). Sem ela, o app roda direto dos fontes. */
// Resolvido a cada createApp(): os testes apontam para um build temporário.
const distDir = () => process.env.SUPERAPP_DIST_DIR || path.join(__dirname, 'dist');
function hasBuiltFront() {
  return process.env.SERVE_SOURCE !== 'true' && fs.existsSync(path.join(distDir(), 'index.html'));
}
/** Único módulo de `lib/` consumido pelo browser (servido ao navegador, sem expor auth/service-role). */
const CLIENT_LIB_FILES = new Set(['uiConfirmation.js']);
const NO_CACHE_FILES = new Set(['index.html', 'sw.js', 'app-version.json']);
const IMMUTABLE_FILES = new Set(['icon-192.png', 'icon-512.png']);
const CONSOLIDATED_ROUTES = new Set(['auth-config', 'statistics', 'roadmap', 'cron-treinar-modelo']);

function setStaticHeaders(res, filePath) {
  const name = path.basename(filePath);
  if (NO_CACHE_FILES.has(name)) {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  } else if (IMMUTABLE_FILES.has(name)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  } else if (/^home-\d+-v\d+\.webp$/.test(name)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
  if (name === 'manifest.json') res.setHeader('Content-Type', 'application/manifest+json');
  if (name === 'sw.js') res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
}

function isPublicRootFile(name) {
  return PUBLIC_ROOT_FILES.has(name) || (/\.png$/i.test(name) && !name.includes('/'));
}

function safeEqual(a, b) {
  const left = crypto.createHash('sha256').update(String(a)).digest();
  const right = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(left, right);
}

function isBasicAuthExempt(reqPath) {
  return reqPath === '/healthz' || reqPath === '/readyz' || reqPath === '/manifest.json' || /^\/[^/]+\.png$/i.test(reqPath);
}

function basicAuth({ user, password }) {
  const attempts = new Map();
  return (req, res, next) => {
    if (isBasicAuthExempt(req.path)) return next();
    const match = String(req.headers.authorization || '').match(/^Basic\s+(.+)$/i);
    if (match) {
      const decoded = Buffer.from(match[1], 'base64').toString('utf8');
      const sep = decoded.indexOf(':');
      const okUser = sep >= 0 && safeEqual(decoded.slice(0, sep), user);
      const okPass = sep >= 0 && safeEqual(decoded.slice(sep + 1), password);
      if (okUser && okPass) { req.fixedAuthVerified = true; return next(); }
    }
    const now = Date.now();
    const key = req.socket.remoteAddress || 'unknown';
    if (attempts.size >= 1000) for (const [ip,entry] of attempts) if (entry.until <= now) attempts.delete(ip);
    const previous = attempts.get(key);
    if (!previous && attempts.size >= 1000) return res.status(429).send('Muitas tentativas. Aguarde um minuto.');
    const entry = previous && previous.until > now ? previous : { count: 0, until: now + 60000 };
    entry.count += 1; attempts.set(key,entry);
    if (entry.count > 20) {
      res.setHeader('Retry-After',String(Math.max(1,Math.ceil((entry.until-now)/1000))));
      return res.status(429).send('Muitas tentativas. Aguarde um minuto.');
    }
    res.setHeader('WWW-Authenticate', 'Basic realm="SUPERAPP", charset="UTF-8"');
    return res.status(401).send('Acesso restrito');
  };
}

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;
const UNLOGGED_PATHS = new Set(['/healthz', '/readyz']);

function requestContext(req, res, next) {
  const incoming = String(req.headers['x-request-id'] || '');
  req.id = REQUEST_ID_PATTERN.test(incoming) ? incoming : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    const isApi = req.path.startsWith('/api/');
    if (UNLOGGED_PATHS.has(req.path) && res.statusCode < 500) return;
    if (!isApi && res.statusCode < 500 && !UNLOGGED_PATHS.has(req.path)) return;
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    logger[level]('request', {
      reqId: req.id,
      method: req.method,
      route: sanitizeRoute(req.path),
      status: res.statusCode,
      durationMs: Math.round(durationMs * 10) / 10,
    });
  });
  next();
}

export function createApp({ readinessProbe = createReadinessProbe() } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use(requestContext);
  app.use((_req,res,next) => { setSecurityHeaders(res); next(); });

  if (process.env.BASIC_AUTH_USER && process.env.BASIC_AUTH_PASSWORD) {
    app.use(basicAuth({ user: process.env.BASIC_AUTH_USER, password: process.env.BASIC_AUTH_PASSWORD }));
  }

  // Comprime respostas textuais negociadas com o cliente; imagens já comprimidas são ignoradas.
  app.use(compression({ threshold: 1024, level: 6 }));

  app.use(express.json({ limit: '4.5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '4.5mb' }));
  app.use(express.text({ limit: '4.5mb' }));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  // Liveness: o processo está de pé (não toca em dependências).
  app.get('/healthz', (req, res) => json(res, 200, { ok: true }));

  // Readiness: banco (PostgREST/Supabase) e Redis respondem; usado pelo healthcheck do Docker.
  app.get('/readyz', async (req, res) => {
    const result = await readinessProbe();
    return json(res, result.ok ? 200 : 503, result);
  });

  app.post('/api/log', async (req, res) => {
    try {
      return await handleClientLog(req, res);
    } catch (err) {
      logger.error('client_log_failed', { reqId: req.id, err: serializeError(err) });
      if (res.headersSent) return res.end();
      return json(res, 500, { error: 'Erro interno do servidor.' });
    }
  });

  app.all('/api/*', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!await enforceRequestLimit(req, res, { action: 'api-ip', limit: 600, windowSeconds: 60 })) return;
    const requestedEndpoint = String(req.path || '').replace(/^\/api\//, '').replace(/\/$/, '');
    const endpoint = requestedEndpoint === 'financeiro-simulador' ? 'financeiro' : CONSOLIDATED_ROUTES.has(requestedEndpoint) ? 'apps' : requestedEndpoint;
    if (requestedEndpoint === 'financeiro-simulador') req.query = { ...req.query, recurso: 'simulador' };
    if (CONSOLIDATED_ROUTES.has(requestedEndpoint)) {
      req.query = { ...req.query, route: requestedEndpoint };
    }
    if (!/^[a-z0-9-]+(\/[a-z0-9-]+)*$/i.test(endpoint)) {
      return json(res, 404, { error: 'Rota de API nao encontrada.' });
    }
    const modulePath = path.join(__dirname, 'api', `${endpoint}.js`);
    if (!fs.existsSync(modulePath)) {
      return json(res, 404, { error: 'Rota de API nao encontrada.' });
    }
    try {
      const { default: handler } = await import(pathToFileURL(modulePath).href);
      return await handler(req, res);
    } catch (err) {
      if (isHttpError(err) && err.status < 500) {
        if (res.headersSent) return res.end();
        return sendError(res, err);
      }
      logger.error('api_unhandled_error', { reqId: req.id, route: `/api/${endpoint}`, method: req.method, err: serializeError(err) });
      if (res.headersSent) return res.end();
      return json(res, 500, { error: 'Erro interno do servidor.' });
    }
  });

  const builtFront = hasBuiltFront();
  if (builtFront) {
    // Arquivos com hash no nome nunca mudam: cache longo e imutável.
    app.use('/assets', express.static(path.join(distDir(), 'assets'), {
      dotfiles: 'ignore',
      index: false,
      immutable: true,
      maxAge: '1y',
    }));
  }

  for (const dir of PUBLIC_DIRS) {
    app.use(`/${dir}`, express.static(path.join(__dirname, dir), {
      dotfiles: 'ignore',
      index: false,
      setHeaders: setStaticHeaders,
    }));
  }

  app.get('/lib/:file', (req, res, next) => {
    const name = req.params.file;
    if (!CLIENT_LIB_FILES.has(name)) return next();
    const filePath = path.join(__dirname, 'lib', name);
    if (!fs.existsSync(filePath)) return next();
    setStaticHeaders(res, name);
    return res.sendFile(filePath);
  });

  app.get('/', (req, res) => {
    setStaticHeaders(res, 'index.html');
    res.sendFile(path.join(builtFront ? distDir() : __dirname, 'index.html'));
  });

  // O PWA abre em /index.html (start_url do manifest). Com build, entrega o mesmo dist de "/";
  // o index.html fonte usa imports "nus" (ex.: echarts/core) que o navegador não resolve.
  app.get('/index.html', (req, res) => {
    setStaticHeaders(res, 'index.html');
    res.sendFile(path.join(builtFront ? distDir() : __dirname, 'index.html'));
  });

  app.get('/:file', (req, res, next) => {
    const name = req.params.file;
    if (!isPublicRootFile(name)) return next();
    const filePath = path.join(__dirname, name);
    if (!fs.existsSync(filePath)) return next();
    setStaticHeaders(res, name);
    return res.sendFile(filePath);
  });

  app.use((req, res) => res.status(404).send('Not found'));

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  loadEnvFile('.env');
  loadEnvFile('.env.local');

  if (process.env.OFFLINE_DEV === 'true' || process.env.NODE_ENV === 'test') {
    logger.error('startup_refused', { reason: 'OFFLINE_DEV=true ou NODE_ENV=test desativam a autenticacao.' });
    process.exit(1);
  }
  const required = process.env.AUTH_MODE === 'fixed'
    ? ['POSTGREST_URL', 'POSTGREST_TOKEN', 'BASIC_AUTH_USER', 'BASIC_AUTH_PASSWORD']
    : ['SUPABASE_URL', 'SUPABASE_ANON_KEY'];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) {
    logger.error('startup_refused', { reason: 'variaveis_obrigatorias_ausentes', missing });
    process.exit(1);
  }
  if (process.env.AUTH_MODE === 'fixed' && String(process.env.BASIC_AUTH_PASSWORD).length < 12) {
    logger.error('startup_refused', { reason: 'BASIC_AUTH_PASSWORD precisa ter pelo menos 12 caracteres com AUTH_MODE=fixed.' });
    process.exit(1);
  }

  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '127.0.0.1';
  createApp().listen(port, host, () => {
    logger.info('server_listening', { host, port });
  });
}
