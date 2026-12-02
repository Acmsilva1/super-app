import { waterDateInSaoPaulo } from './service/consumoAguaLocalService.js';

export const HOME_WATER_SNAPSHOT_KEY = 'superapp:saude:home-water-quick:v1';
const MAX_PROFILES = 20;

function positiveId(value) {
  const id = Number(value);
  return Number.isFinite(id) && id > 0 ? id : null;
}

function normalizeConfig(config) {
  if (!config || typeof config !== 'object') return null;
  const meta = Number(config.meta_ml);
  if (!Number.isFinite(meta) || meta <= 0) return null;
  return { nome: String(config.nome ?? 'Água'), meta_ml: meta };
}

function normalizeToday(today) {
  if (!today || typeof today !== 'object') return null;
  const meta = Number(today.meta_ml);
  const realizado = Number(today.realizado_ml);
  if (!Number.isFinite(meta) || meta <= 0 || !Number.isFinite(realizado) || realizado < 0) return null;
  return { ...(today.id != null ? { id: today.id } : {}), data: String(today.data || ''), meta_ml: meta, realizado_ml: realizado };
}

export function emptyWaterSnapshot() {
  return { profiles: [], profileId: null, entries: {} };
}

export function readWaterSnapshot(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(HOME_WATER_SNAPSHOT_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.profiles)) return emptyWaterSnapshot();
    const profiles = parsed.profiles
      .map((profile) => ({ id: positiveId(profile?.id), nome: String(profile?.nome ?? '') }))
      .filter((profile) => profile.id != null && profile.nome)
      .slice(0, MAX_PROFILES);
    const entries = {};
    for (const profile of profiles) {
      const entry = parsed.entries?.[profile.id];
      const config = normalizeConfig(entry?.config);
      const today = normalizeToday(entry?.today);
      if (config && today) entries[profile.id] = { config, today };
    }
    const profileId = positiveId(parsed.profileId);
    return { profiles, profileId: profiles.some((profile) => profile.id === profileId) ? profileId : null, entries };
  } catch {
    return emptyWaterSnapshot();
  }
}

export function writeWaterSnapshot(snapshot, storage = globalThis.localStorage) {
  try {
    storage?.setItem(HOME_WATER_SNAPSHOT_KEY, JSON.stringify({
      profiles: snapshot.profiles.map((profile) => ({ id: profile.id, nome: profile.nome })),
      profileId: snapshot.profileId,
      entries: snapshot.entries,
    }));
  } catch {
    /* storage indisponível */
  }
}

/** Dia anterior vira 0 ml com a mesma meta até o servidor confirmar o dia atual. */
export function waterEntryForToday(entry, dateKey = waterDateInSaoPaulo()) {
  if (!entry) return null;
  if (entry.today.data === dateKey) return entry;
  return { config: entry.config, today: { data: dateKey, meta_ml: entry.today.meta_ml, realizado_ml: 0 } };
}
