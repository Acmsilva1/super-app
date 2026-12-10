/**
 * Readiness: confere de verdade as dependências (PostgREST/DB e Redis) com timeouts curtos.
 * O resultado fica em cache por alguns segundos para que chamadas externas a /readyz
 * não virem carga no banco.
 */
import { isFixedAuthMode } from './authMode.js';
import { pingRateLimitRedis } from './actionRateLimit.js';

// O banco (Supabase/PostgREST) chega a levar 1–2,5 s por consulta; 5 s evita falso 503.
// O timeout do HEALTHCHECK (Dockerfile/compose) precisa ser maior que DB_CHECK_TIMEOUT_MS + folga.
export const DB_CHECK_TIMEOUT_MS = 5000;
export const REDIS_CHECK_TIMEOUT_MS = 2000;
const CACHE_MS = 5000;
const REACHABLE_ERROR_CODES = new Set(['42P01', 'PGRST205']);

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label}_timeout`)), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export async function checkDatabase({ timeoutMs = DB_CHECK_TIMEOUT_MS, env = process.env, request = fetch, getClient } = {}) {
  if (isFixedAuthMode()) {
    const url = String(env.POSTGREST_URL || '').replace(/\/+$/, '');
    if (!url || !env.POSTGREST_TOKEN) return 'not_configured';
    const res = await request(`${url}/`, {
      method: 'HEAD',
      headers: { Authorization: `Bearer ${env.POSTGREST_TOKEN}` },
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'error',
    });
    return res.status < 500 ? 'ok' : 'fail';
  }
  const client = getClient ? await getClient() : (await import('./supabase.js')).supabase;
  let query = client.from('app_user_roles').select('user_id', { head: true }).limit(1);
  if (typeof query.abortSignal === 'function') query = query.abortSignal(AbortSignal.timeout(timeoutMs));
  const { error } = await withTimeout(Promise.resolve(query), timeoutMs + 200, 'db');
  if (!error) return 'ok';
  if (REACHABLE_ERROR_CODES.has(String(error.code || ''))) return 'ok';
  return 'fail';
}

export async function checkRedis({ timeoutMs = REDIS_CHECK_TIMEOUT_MS, env = process.env, ping = pingRateLimitRedis } = {}) {
  if ((env.RATE_LIMIT_BACKEND || 'postgres') !== 'redis' || !env.REDIS_URL) return 'skipped';
  const reply = await withTimeout(ping(), timeoutMs, 'redis');
  return reply === 'PONG' ? 'ok' : 'fail';
}

async function safe(check) {
  try { return await check(); } catch { return 'fail'; }
}

export async function runReadinessChecks(deps = {}) {
  const [db, redis] = await Promise.all([
    safe(() => (deps.checkDatabase || checkDatabase)(deps)),
    safe(() => (deps.checkRedis || checkRedis)(deps)),
  ]);
  const checks = { db, redis };
  const ok = Object.values(checks).every((value) => value === 'ok' || value === 'skipped');
  return { ok, checks };
}

export function createReadinessProbe({ cacheMs = CACHE_MS, now = () => Date.now(), run = runReadinessChecks } = {}) {
  let cached = null;
  let inflight = null;
  return async function probe() {
    if (cached && now() - cached.at < cacheMs) return cached.result;
    if (!inflight) {
      inflight = run().then((result) => {
        cached = { at: now(), result };
        return result;
      }).finally(() => { inflight = null; });
    }
    return inflight;
  };
}
