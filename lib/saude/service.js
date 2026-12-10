/**
 * Saúde, camada de serviço: regras de perfis, água, agenda de alertas, dietas e catálogo.
 * Acesso a dados só pelo repositório (lib/saude/repository.js), que aplica o filtro de dono.
 */
import { ALERT_SCHEDULE_FIELDS, alertScheduleSection } from '../../features/saude/service/alertScheduleConfig.js';
import { resolveOwnedRecord } from '../scopedOwnership.js';
import { saudeDb } from './repository.js';
import { TABELAS_NUTRICIONAIS } from '../../features/saude/data/tabelasNutricionais.js';
import { ALIMENTOS_NUTRICIONAIS } from '../../features/saude/data/alimentosNutricionais.js';
import { calcularImc } from '../../features/saude/service/perfilSaudeService.js';
import { DIET_WEEK } from '../../features/saude/service/dietasService.js';
import { normalizeAlertSchedule, validateAlertSchedule } from '../../features/saude/service/alertScheduleConfig.js';
import { dietFoodReferenceNote, dietQuantity, enrichDietNutrition, foodUnitWeight, matchFoodForDietItem, nutritionForDietItem } from '../../features/saude/service/alimentosService.js';
import { TABELA_NUTRICIONAL, TABELA_ALIMENTOS, TABELA_DIETAS, TABELA_PERFIS, TABELA_PERFIL_MEDIDAS, TABELA_AGUA_METAS, TABELA_AGUA_LOGS, RESOURCE_CONSUMO_AGUA, TABELA_ALERTAS_AGENDA, PROFILE_MEASURE_FIELDS } from './constants.js';
import { validateFoodPayload, parseId, dateInSaoPaulo, slugify } from './validation.js';

export let offlineNutritionRows = bundledNutritionRows();

export let offlineFoods = bundledFoodRows();

export let offlineDiets = [];

export let offlineProfiles = [];

export let offlineProfileMeasurements = [];

export const offlineWaterGoals = new Map();

export const offlineWaterCheckins = new Map();

export let offlineWaterLogs = [];

export const offlineAlertSchedules = new Map();

export function isMissingTableError(error) {
  const code = String(error?.code || '');
  const message = String(error?.message || '').toLowerCase();
  return code === '42P01'
    || code === 'PGRST205'
    || message.includes('does not exist')
    || message.includes('schema cache');
}

export function bundledNutritionRows() {
  return TABELAS_NUTRICIONAIS.map((row) => ({ ...row }));
}

export function bundledFoodRows() {
  return ALIMENTOS_NUTRICIONAIS.map((row) => ({ ...row, id: row.source_order }));
}

export function isOfflineMode() {
  return process.env.NODE_ENV === 'test' || process.env.OFFLINE_DEV === 'true';
}

export function profileMeasurement(profile, id, timestamp = new Date().toISOString()) {
  return {
    id,
    perfil_id: profile.id,
    ...Object.fromEntries(PROFILE_MEASURE_FIELDS.map((field) => [field, profile[field]])),
    imc: calcularImc(profile.peso_kg, profile.altura_cm),
    registrado_em: timestamp,
  };
}

export function withProfileHistory(profiles, measurements) {
  return profiles.map((profile) => ({
    ...profile,
    imc: calcularImc(profile.peso_kg, profile.altura_cm),
    historico: measurements.filter((row) => Number(row.perfil_id) === Number(profile.id)),
  }));
}

export function waterResult(config, today, history, storage, profiles = null, profileId = null) {
  return {
    resource: RESOURCE_CONSUMO_AGUA,
    storage,
    ...(Array.isArray(profiles) ? { profiles: profiles.map((profile) => ({ id: profile.id, nome: profile.nome })) } : {}),
    profile_id: profileId,
    config: config ? { nome: config.nome, meta_ml: Number(config.meta_ml) } : null,
    today: today ? {
      id: today.id,
      data: today.data_local,
      meta_ml: Number(today.meta_ml),
      realizado_ml: Number(today.realizado_ml),
    } : null,
    history: (history || []).map((row) => ({
      id: row.id,
      data: row.data_local,
      meta_ml: Number(row.meta_ml),
      realizado_ml: Number(row.realizado_ml),
    })),
  };
}

export async function loadSaudeProfilesForWater(userId, includeAllUsers = false) {
  if (isOfflineMode()) {
    return {
      rows: offlineProfiles
        .filter((row) => includeAllUsers || row.created_by === userId)
        .map((row) => ({ id: row.id, nome: row.nome })),
      storage: 'memory',
    };
  }
  const db = await saudeDb();
  let query = db.owned(TABELA_PERFIS, userId, { isAdmin: includeAllUsers }).select('id,nome').order('created_at', { ascending: true });
  const { data, error } = await query;
  return error ? { error } : { rows: data || [], storage: 'supabase' };
}

export async function requireSaudeProfileForWater(userId, profileId, isAdmin = false) {
  const id = parseId(profileId);
  if (!id) return { invalid: true };
  if (isOfflineMode()) {
    const profile = resolveOwnedRecord(offlineProfiles.find((row) => Number(row.id) === id), userId, isAdmin);
    if (!profile) return { notFound: true };
    return { profile: { id: profile.id, nome: profile.nome, created_by: profile.created_by }, storage: 'memory' };
  }
  const db = await saudeDb();
  const query = db.owned(TABELA_PERFIS, userId, { isAdmin }).select('id,nome,created_by').eq('id', id);
  const { data, error, status, statusText } = await query.maybeSingle();
  if (error) return { error, status, statusText };
  if (!data) return { notFound: true };
  return { profile: data, storage: 'supabase' };
}

export async function mutationOwner(userId, profileId, isAdmin, measurementId = null) {
  if (measurementId) {
    if (isOfflineMode()) {
      const measurement = offlineProfileMeasurements.find((row) => Number(row.id) === measurementId);
      if (!measurement) return { notFound: true };
      profileId = measurement.perfil_id;
    } else {
      const db = await saudeDb();
      // Só descobre o perfil da medição; a checagem de dono vem logo abaixo.
      const { data, error } = await db.parentLookup(TABELA_PERFIL_MEDIDAS)
        .select('perfil_id').eq('id', measurementId).maybeSingle();
      if (error) return { error };
      if (!data) return { notFound: true };
      profileId = data.perfil_id;
    }
  }
  const result = await requireSaudeProfileForWater(userId, profileId, isAdmin);
  if (result.error || result.notFound || result.invalid) return result;
  return { userId: result.profile.created_by };
}

export async function deleteProfile(id, userId, isAdmin) {
  const owner = await mutationOwner(userId, id, isAdmin);
  if (!owner.userId) return owner;
  if (isOfflineMode()) {
    offlineProfiles = offlineProfiles.filter((row) => Number(row.id) !== id);
    offlineProfileMeasurements = offlineProfileMeasurements.filter((row) => Number(row.perfil_id) !== id);
    offlineDiets = offlineDiets.filter((row) => Number(row.perfil_id) !== id);
    offlineWaterLogs = offlineWaterLogs.filter((row) => Number(row.perfil_id) !== id);
    offlineWaterGoals.delete(`${owner.userId}:${id}`);
    offlineAlertSchedules.delete(`${owner.userId}:${id}`);
    return { storage: 'memory' };
  }
  const db = await saudeDb();
  // As FKs removem medidas, dietas, água e agenda na mesma transação.
  const { data, error } = await db.owned(TABELA_PERFIS, owner.userId)
    .delete().eq('id', id).select('id').maybeSingle();
  return error ? { error } : data ? { storage: 'supabase' } : { notFound: true };
}

export async function deleteWaterGoal(profileId, userId, isAdmin = false) {
  const owner = await mutationOwner(userId, profileId, isAdmin);
  if (!owner.userId) return owner;
  userId = owner.userId;
  if (isOfflineMode()) {
    const key = `${userId}:${profileId}`;
    if (!offlineWaterGoals.has(key)) return { notFound: true };
    offlineWaterGoals.delete(key);
    offlineWaterLogs = offlineWaterLogs.filter((row) => !(Number(row.perfil_id) === profileId && row.created_by === userId));
    return loadWater(userId, profileId);
  }
  const db = await saudeDb();
  const { error: logsError } = await db.owned(TABELA_AGUA_LOGS, userId)
    .delete().eq('perfil_id', profileId);
  if (logsError) return { error: logsError };
  const { data, error } = await db.owned(TABELA_AGUA_METAS, userId)
    .delete().eq('perfil_id', profileId).select('perfil_id').maybeSingle();
  if (error) return { error };
  if (!data) return { notFound: true };
  return loadWater(userId, profileId);
}

export async function loadWater(userId, requestedProfileId = null, { includeProfiles = true, isAdmin = false } = {}) {
  const today = dateInSaoPaulo(new Date());
  const profileResult = includeProfiles ? await loadSaudeProfilesForWater(userId, isAdmin) : null;
  if (profileResult?.error) return profileResult;
  const profiles = profileResult?.rows || null;
  let profileId = parseId(requestedProfileId);
  if (requestedProfileId != null) {
    const owned = await requireSaudeProfileForWater(userId, requestedProfileId, isAdmin);
    if (owned.error) return owned;
    if (owned.invalid) return { invalidProfile: true };
    if (owned.notFound) return { notFound: true };
    profileId = owned.profile.id;
  } else if (profiles?.length) {
    profileId = profiles[0]?.id || null;
  }
  if (!profileId) return waterResult(null, null, [], profileResult?.storage || 'supabase', profiles, null);
  if (isOfflineMode()) {
    const config = offlineWaterGoals.get(`${userId}:${profileId}`)
      || (isAdmin ? [...offlineWaterGoals.entries()].find(([key]) => key.endsWith(`:${profileId}`))?.[1] : null)
      || null;
    if (!config?.meta_ml) return waterResult(null, null, [], 'memory', profiles, profileId);
    let todayRow = offlineWaterLogs.find((row) => Number(row.perfil_id) === Number(profileId)
      && (isAdmin || row.created_by === userId) && row.data_local === today);
    const ownerCanInitialize = !isAdmin || offlineProfiles.some((row) => Number(row.id) === Number(profileId) && row.created_by === userId);
    if (!todayRow && ownerCanInitialize) {
      todayRow = {
        id: Math.max(0, ...offlineWaterLogs.map((row) => Number(row.id) || 0)) + 1,
        created_by: userId,
        perfil_id: profileId,
        data_local: today,
        meta_ml: config.meta_ml,
        realizado_ml: 0,
      };
      offlineWaterLogs.push(todayRow);
    }
    const history = offlineWaterLogs
      .filter((row) => (isAdmin || row.created_by === userId) && Number(row.perfil_id) === Number(profileId) && row.data_local < today)
      .sort((a, b) => b.data_local.localeCompare(a.data_local))
      .filter(row => row.meta_ml != null).slice(0, 90);
    if (!todayRow && isAdmin) todayRow = { data_local: today, meta_ml: config.meta_ml, realizado_ml: 0 };
    return waterResult(config, todayRow, history, 'memory', profiles, profileId);
  }

  const db = await saudeDb();
  let configRequest = db.owned(TABELA_AGUA_METAS, userId, { isAdmin })
    .select('nome,meta_ml').eq('perfil_id', profileId);
  let todayRequest = db.owned(TABELA_AGUA_LOGS, userId, { isAdmin })
    .select('id,data_local,meta_ml,realizado_ml').eq('perfil_id', profileId).eq('data_local', today);
  const historyRequest = db.owned(TABELA_AGUA_LOGS, userId, { isAdmin })
    .select('id,data_local,meta_ml,realizado_ml').eq('perfil_id', profileId).lt('data_local', today).not('meta_ml','is',null)
    .order('data_local', { ascending: false }).limit(90);
  configRequest = configRequest.maybeSingle();
  todayRequest = todayRequest.maybeSingle();
  const [configResult, todayResult, historyResult] = await Promise.all([configRequest, todayRequest, historyRequest]);
  const { data: config, error: configError } = configResult;
  if (configError) return { error: configError };
  if (!config?.meta_ml) return waterResult(null, null, [], 'supabase', profiles, profileId);
  let { data: todayRow, error: todayError } = todayResult;
  if (todayError) return { error: todayError };
  const ownerProfile = isAdmin ? await requireSaudeProfileForWater(userId, profileId, true) : null;
  if (ownerProfile?.error) return ownerProfile;
  const ownerCanInitialize = !isAdmin || ownerProfile?.profile?.created_by === userId;
  if (!todayRow && ownerCanInitialize) {
    const { data: inserted, error: insertError } = await db.owned(TABELA_AGUA_LOGS, userId).insert({
      created_by: userId, perfil_id: profileId, data_local: today,
      meta_ml: config.meta_ml, realizado_ml: 0,
    }).select('id,data_local,meta_ml,realizado_ml').single();
    if (insertError?.code === '23505') {
      const { data: concurrentRow, error: concurrentError } = await db.owned(TABELA_AGUA_LOGS, userId)
        .select('id,data_local,meta_ml,realizado_ml')
        .eq('perfil_id', profileId).eq('data_local', today).single();
      if (concurrentError) return { error: concurrentError };
      todayRow = concurrentRow;
    } else {
      if (insertError) return { error: insertError };
      todayRow = inserted;
    }
  }
  const { data: history, error: historyError } = historyResult;
  if (!todayRow && isAdmin) todayRow = { data_local: today, meta_ml: config.meta_ml, realizado_ml: 0 };
  return historyError ? { error: historyError } : waterResult(config, todayRow, history, 'supabase', profiles, profileId);
}

export async function saveWaterGoal(payload, userId, isAdmin = false) {
  const owner = await mutationOwner(userId, payload.profile_id, isAdmin);
  if (!owner.userId) return owner;
  userId = owner.userId;
  const today = dateInSaoPaulo(new Date());
  const profileResult = await requireSaudeProfileForWater(userId, payload.profile_id);
  if (profileResult.error) return profileResult;
  if (profileResult.notFound) return { notFound: true };
  const profileId = profileResult.profile.id;
  if (isOfflineMode()) {
    const todayRow = offlineWaterLogs.find((row) => row.created_by === userId && Number(row.perfil_id) === Number(profileId) && row.data_local === today);
    offlineWaterGoals.set(`${userId}:${profileId}`, { nome: payload.nome, meta_ml: payload.meta_ml });
    if (todayRow) todayRow.meta_ml = payload.meta_ml;
    return loadWater(userId, profileId);
  }

  const db = await saudeDb();
  const { data: current, error: currentError } = await db.owned(TABELA_AGUA_LOGS, userId)
    .select('id,realizado_ml').eq('perfil_id', profileId).eq('data_local', today).maybeSingle();
  if (currentError) return { error: currentError };

  const { error: goalError } = await db.owned(TABELA_AGUA_METAS, userId)
    .upsert({ created_by: userId, perfil_id: profileId, nome: payload.nome, meta_ml: payload.meta_ml }, { onConflict: 'created_by,perfil_id' });
  if (goalError) return { error: goalError };

  const dailyQuery = current
    ? db.owned(TABELA_AGUA_LOGS, userId).update({ meta_ml: payload.meta_ml }).eq('id', current.id)
    : db.owned(TABELA_AGUA_LOGS, userId).insert({ created_by: userId, perfil_id: profileId, data_local: today, meta_ml: payload.meta_ml, realizado_ml: 0 });
  const { error: dailyError } = await dailyQuery;
  if (dailyError) return { error: dailyError };
  return loadWater(userId, profileId);
}

export async function updateWaterProgress(payload, userId, isAdmin = false) {
  const owner = await mutationOwner(userId, payload.profile_id, isAdmin);
  if (!owner.userId) return owner;
  userId = owner.userId;
  const today = dateInSaoPaulo(new Date());
  if (isOfflineMode()) {
    const loaded = await loadWater(userId, payload.profile_id);
    if (!loaded.config || !loaded.today) return { notFound: true };
    const key = `${userId}:${payload.request_id}`;
    const previous = offlineWaterCheckins.get(key);
    if (previous && (previous.profile_id !== payload.profile_id || previous.quantidade_ml !== payload.quantidade_ml || previous.date !== today)) return {conflict:true};
    const row = offlineWaterLogs.find(item=>item.created_by===userId && Number(item.perfil_id)===payload.profile_id && item.data_local===today);
    if (!previous && row.realizado_ml+payload.quantidade_ml>100000) return {error:{message:"Limite de registros do dia atingido."}};
    if (!previous) { row.realizado_ml += payload.quantidade_ml; offlineWaterCheckins.set(key,{...payload,date:today}); }
    return loadWater(userId,payload.profile_id);
  }
  const db = await saudeDb();
  const {data,error} = await db.rpc('saude_record_water_ml',{
    p_owner:userId,p_profile:payload.profile_id,p_amount:payload.quantidade_ml,p_request:payload.request_id,
  });
  if (error) {
    if (/water_goal_required/.test(error.message || '')) return {notFound:true};
    if (/water_request_conflict/.test(error.message || '')) return {conflict:true};
    if (error.code==='PGRST202') return {error:{message:'Aplique a migration de consumo de água em ml antes de registrar.'}};
    return {error};
  }
  return {resource:RESOURCE_CONSUMO_AGUA,storage:'supabase',profile_id:payload.profile_id,today:data};
}

export async function loadAlertSchedule(profileId, userId, isAdmin = false) {
  const owned = await requireSaudeProfileForWater(userId, profileId, isAdmin);
  if (owned.error || owned.notFound || owned.invalid) return owned;
  if (isOfflineMode()) {
    const row = offlineAlertSchedules.get(`${userId}:${profileId}`)
      || (isAdmin ? [...offlineAlertSchedules.entries()].find(([key]) => key.endsWith(`:${profileId}`))?.[1] : null)
      || null;
    return { row: normalizeAlertSchedule(row), storage: 'memory' };
  }
  const db = await saudeDb();
  let query = db.owned(TABELA_ALERTAS_AGENDA, userId, { isAdmin })
    .select('perfil_id,agua_ativo,agua_intervalo_horas,agua_inicio,agua_fim,dieta_ativa,dieta_id,dieta_horarios,updated_at').eq('perfil_id', profileId);
  const { data, error } = await query.maybeSingle();
  if (error) return { error };
  return { row: normalizeAlertSchedule(data), storage: 'supabase', updated_at: data?.updated_at || null };
}

export async function saveAlertSchedule(profileId, payload, userId, isAdmin = false) {
  if (payload.section && !Object.hasOwn(ALERT_SCHEDULE_FIELDS, payload.section)) return { validationError: 'Seção de alertas inválida.' };
  let current;
  if (payload.section) {
    current = await loadAlertSchedule(profileId, userId, isAdmin);
    if (current.error || current.notFound || current.invalid) return current;
  }
  const validation = validateAlertSchedule(payload.section
    ? { ...current.row, ...alertScheduleSection(payload, payload.section) }
    : payload);
  if (validation.error) return { validationError: validation.error };
  const owned = await requireSaudeProfileForWater(userId, profileId, isAdmin);
  if (owned.error || owned.notFound || owned.invalid) return owned;
  const scheduleOwnerId = owned.profile.created_by || userId;
  if (validation.data.dieta_id !== null) {
    if (isOfflineMode()) {
      const dietExists = offlineDiets.some((diet) => Number(diet.id) === validation.data.dieta_id
        && Number(diet.perfil_id) === Number(profileId)
        && (isAdmin || diet.created_by === userId));
      if (!dietExists) return { dietNotFound: true };
    } else {
      const db = await saudeDb();
      let query = db.owned(TABELA_DIETAS, userId, { isAdmin })
        .select('id').eq('id', validation.data.dieta_id).eq('perfil_id', profileId);
      const { data: diet, error: dietError, status, statusText } = await query.maybeSingle();
      if (dietError) return { error: dietError, status, statusText };
      if (!diet) return { dietNotFound: true };
    }
  }
  const row = { perfil_id: profileId, created_by: scheduleOwnerId,
    ...(payload.section ? alertScheduleSection(validation.data, payload.section) : validation.data) };
  const mergedRow = { ...current?.row, ...row };
  if (isOfflineMode()) {
    offlineAlertSchedules.set(`${scheduleOwnerId}:${profileId}`, mergedRow);
    return { row: normalizeAlertSchedule(mergedRow), storage: 'memory' };
  }
  const db = await saudeDb();
  const { data, error, status, statusText } = await db.owned(TABELA_ALERTAS_AGENDA, scheduleOwnerId)
    .upsert(row, { onConflict: 'perfil_id' })
    .select('perfil_id,agua_ativo,agua_intervalo_horas,agua_inicio,agua_fim,dieta_ativa,dieta_id,dieta_horarios,updated_at')
    .single();
  return error
    ? { error, status, statusText }
    : { row: normalizeAlertSchedule(data), storage: 'supabase', updated_at: data.updated_at };
}

export async function loadProfiles(userId, includeAllUsers = false) {
  if (isOfflineMode()) return { rows: withProfileHistory(offlineProfiles.filter((row) => includeAllUsers || row.created_by === userId), offlineProfileMeasurements), storage: 'memory' };
  const db = await saudeDb();
  let profilesQuery = db.owned(TABELA_PERFIS, userId, { isAdmin: includeAllUsers })
    .select('id,nome,sexo,data_nascimento,data_medicao,peso_kg,altura_cm,created_by,created_at,updated_at')
    .order('created_at', { ascending: true });
  const { data: profiles, error } = await profilesQuery;
  if (error) return { error };
  if (!profiles?.length) return { rows: [], storage: 'supabase' };
  const ids = profiles.map((profile) => profile.id);
  let measurementsQuery = db.owned(TABELA_PERFIL_MEDIDAS, userId, { isAdmin: includeAllUsers })
    .select('id,perfil_id,peso_kg,altura_cm,imc,registrado_em')
    .in('perfil_id', ids)
    .order('registrado_em', { ascending: false });
  const { data: measurements, error: historyError } = await measurementsQuery;
  return historyError ? { error: historyError } : { rows: withProfileHistory(profiles, measurements || []), storage: 'supabase' };
}

export async function createProfile(payload, userId) {
  if (isOfflineMode()) {
    const id = Math.max(0, ...offlineProfiles.map((profile) => Number(profile.id) || 0)) + 1;
    const timestamp = new Date().toISOString();
    const row = { id, ...payload, created_by: userId, created_at: timestamp, updated_at: timestamp };
    offlineProfiles.push(row);
    offlineProfileMeasurements.unshift(profileMeasurement(row, offlineProfileMeasurements.length + 1, timestamp));
    return { row: withProfileHistory([row], offlineProfileMeasurements)[0], storage: 'memory' };
  }
  const db = await saudeDb();
  const { data, error } = await db.owned(TABELA_PERFIS, userId).insert({ ...payload, created_by: userId })
    .select('id,nome,sexo,data_nascimento,data_medicao,peso_kg,altura_cm,created_at,updated_at').single();
  if (error) return { error };
  const loaded = await loadProfiles(userId);
  if (loaded.error) return loaded;
  return { row: loaded.rows.find((profile) => Number(profile.id) === Number(data.id)), storage: 'supabase' };
}

export async function updateProfile(id, payload, userId, isAdmin = false) {
  const owner = await mutationOwner(userId, id, isAdmin);
  if (!owner.userId) return owner;
  userId = owner.userId;
  if (isOfflineMode()) {
    const index = offlineProfiles.findIndex((profile) => Number(profile.id) === id);
    if (index < 0) return { notFound: true };
    const previous = offlineProfiles[index];
    const measuresChanged = PROFILE_MEASURE_FIELDS.some((field) => previous[field] !== payload[field]);
    const measurementDateChanged = previous.data_medicao !== payload.data_medicao;
    const row = { ...previous, ...payload, updated_at: new Date().toISOString() };
    offlineProfiles[index] = row;
    if (measuresChanged) {
      offlineProfileMeasurements.unshift(profileMeasurement(row, offlineProfileMeasurements.length + 1, new Date().toISOString()));
    } else if (measurementDateChanged) {
      const latest = offlineProfileMeasurements
        .filter((measurement) => Number(measurement.perfil_id) === id)
        .sort((a, b) => Number(b.id) - Number(a.id))[0];
      if (latest) latest.registrado_em = `${payload.data_medicao}T12:00:00-03:00`;
    }
    return { row: withProfileHistory([row], offlineProfileMeasurements)[0], storage: 'memory' };
  }
  const db = await saudeDb();
  const { data, error } = await db.owned(TABELA_PERFIS, userId).update(payload).eq('id', id).select('id').maybeSingle();
  if (error) return { error };
  if (!data) return { notFound: true };
  const loaded = await loadProfiles(userId);
  if (loaded.error) return loaded;
  return { row: loaded.rows.find((profile) => Number(profile.id) === id), storage: 'supabase' };
}

export async function updateProfileMeasurement(id, payload, userId, isAdmin = false) {
  const owner = await mutationOwner(userId, null, isAdmin, id);
  if (!owner.userId) return owner;
  userId = owner.userId;
  const timestamp = `${payload.data_medicao}T12:00:00-03:00`;
  const measurementPayload = Object.fromEntries(PROFILE_MEASURE_FIELDS.map((field) => [field, payload[field]]));

  if (isOfflineMode()) {
    const index = offlineProfileMeasurements.findIndex((measurement) => Number(measurement.id) === id);
    if (index < 0) return { notFound: true };
    const current = offlineProfileMeasurements[index];
    offlineProfileMeasurements[index] = { ...current, ...measurementPayload, imc: calcularImc(payload.peso_kg, payload.altura_cm), registrado_em: timestamp };
    const latestId = Math.max(...offlineProfileMeasurements.filter((measurement) => Number(measurement.perfil_id) === Number(current.perfil_id)).map((measurement) => Number(measurement.id)));
    if (id === latestId) {
      const profileIndex = offlineProfiles.findIndex((profile) => Number(profile.id) === Number(current.perfil_id));
      if (profileIndex >= 0) offlineProfiles[profileIndex] = { ...offlineProfiles[profileIndex], ...measurementPayload, data_medicao: payload.data_medicao, updated_at: new Date().toISOString() };
    }
    const profile = withProfileHistory(offlineProfiles, offlineProfileMeasurements).find((item) => Number(item.id) === Number(current.perfil_id));
    return { row: profile, storage: 'memory' };
  }

  const db = await saudeDb();
  const { data: current, error: currentError } = await db.owned(TABELA_PERFIL_MEDIDAS, userId)
    .select('id,perfil_id').eq('id', id).maybeSingle();
  if (currentError) return { error: currentError };
  if (!current) return { notFound: true };

  const { data: latestRows, error: latestError } = await db.owned(TABELA_PERFIL_MEDIDAS, userId)
    .select('id').eq('perfil_id', current.perfil_id).order('id', { ascending: false }).limit(1);
  if (latestError) return { error: latestError };

  const { data: updated, error: updateError } = await db.owned(TABELA_PERFIL_MEDIDAS, userId)
    .update({ ...measurementPayload, registrado_em: timestamp }).eq('id', id).select('id').maybeSingle();
  if (updateError) return { error: updateError };
  if (!updated) return { notFound: true };

  if (Number(latestRows?.[0]?.id) === id) {
    const { error: profileError } = await db.owned(TABELA_PERFIS, userId)
      .update({ ...measurementPayload, data_medicao: payload.data_medicao }).eq('id', current.perfil_id);
    if (profileError) return { error: profileError };
  }

  const loaded = await loadProfiles(userId);
  if (loaded.error) return loaded;
  return { row: loaded.rows.find((profile) => Number(profile.id) === Number(current.perfil_id)), storage: 'supabase' };
}

export async function createWeightMeasurement(payload, userId, isAdmin = false) {
  const owner = await mutationOwner(userId, payload.perfil_id, isAdmin);
  if (!owner.userId) return owner;
  userId = owner.userId;
  const timestamp = new Date().toISOString();
  if (isOfflineMode()) {
    const profileIndex = offlineProfiles.findIndex((profile) => Number(profile.id) === payload.perfil_id);
    if (profileIndex < 0) return { notFound: true };
    const row = { ...offlineProfiles[profileIndex], peso_kg: payload.peso_kg, data_medicao: dateInSaoPaulo(timestamp), updated_at: timestamp };
    offlineProfiles[profileIndex] = row;
    offlineProfileMeasurements.unshift(profileMeasurement(row, Math.max(0, ...offlineProfileMeasurements.map((item) => Number(item.id) || 0)) + 1, timestamp));
    return { row: withProfileHistory([row], offlineProfileMeasurements)[0], storage: 'memory' };
  }

  const db = await saudeDb();
  const { data: profile, error: profileError } = await db.owned(TABELA_PERFIS, userId)
    .select('id,peso_kg,altura_cm').eq('id', payload.perfil_id).maybeSingle();
  if (profileError) return { error: profileError };
  if (!profile) return { notFound: true };

  if (Number(profile.peso_kg) === payload.peso_kg) {
    const { error } = await db.owned(TABELA_PERFIL_MEDIDAS, userId).insert({
      perfil_id: profile.id,
      created_by: userId,
      peso_kg: payload.peso_kg,
      altura_cm: profile.altura_cm,
      registrado_em: timestamp,
    });
    if (error) return { error };
  } else {
    const { error } = await db.owned(TABELA_PERFIS, userId).update({ peso_kg: payload.peso_kg, data_medicao: dateInSaoPaulo(timestamp) })
      .eq('id', profile.id);
    if (error) return { error };
  }

  const loaded = await loadProfiles(userId);
  if (loaded.error) return loaded;
  return { row: loaded.rows.find((item) => Number(item.id) === Number(profile.id)), storage: 'supabase' };
}

export async function deleteProfileMeasurement(id, userId, isAdmin = false) {
  const owner = await mutationOwner(userId, null, isAdmin, id);
  if (!owner.userId) return owner;
  userId = owner.userId;
  if (isOfflineMode()) {
    const current = offlineProfileMeasurements.find((measurement) => Number(measurement.id) === id);
    if (!current) return { notFound: true };
    const latestId = Math.max(...offlineProfileMeasurements.filter((measurement) => Number(measurement.perfil_id) === Number(current.perfil_id)).map((measurement) => Number(measurement.id)));
    offlineProfileMeasurements = offlineProfileMeasurements.filter((measurement) => Number(measurement.id) !== id);
    if (id === latestId) {
      const replacement = offlineProfileMeasurements
        .filter((measurement) => Number(measurement.perfil_id) === Number(current.perfil_id))
        .sort((a, b) => Number(b.id) - Number(a.id))[0];
      const profileIndex = offlineProfiles.findIndex((profile) => Number(profile.id) === Number(current.perfil_id));
      if (replacement && profileIndex >= 0) {
        offlineProfiles[profileIndex] = {
          ...offlineProfiles[profileIndex],
          ...Object.fromEntries(PROFILE_MEASURE_FIELDS.map((field) => [field, replacement[field]])),
          data_medicao: replacement.registrado_em.slice(0, 10),
          updated_at: new Date().toISOString(),
        };
      }
    }
    const profile = withProfileHistory(offlineProfiles, offlineProfileMeasurements).find((item) => Number(item.id) === Number(current.perfil_id));
    return { row: profile, storage: 'memory' };
  }

  const db = await saudeDb();
  const { data: current, error: currentError } = await db.owned(TABELA_PERFIL_MEDIDAS, userId)
    .select('id,perfil_id').eq('id', id).maybeSingle();
  if (currentError) return { error: currentError };
  if (!current) return { notFound: true };

  const { data: latestBefore, error: latestBeforeError } = await db.owned(TABELA_PERFIL_MEDIDAS, userId)
    .select('id').eq('perfil_id', current.perfil_id).order('id', { ascending: false }).limit(1);
  if (latestBeforeError) return { error: latestBeforeError };

  const { data: deleted, error: deleteError } = await db.owned(TABELA_PERFIL_MEDIDAS, userId)
    .delete().eq('id', id).select('id').maybeSingle();
  if (deleteError) return { error: deleteError };
  if (!deleted) return { notFound: true };

  if (Number(latestBefore?.[0]?.id) === id) {
    const { data: replacements, error: replacementError } = await db.owned(TABELA_PERFIL_MEDIDAS, userId)
      .select('peso_kg,altura_cm,registrado_em')
      .eq('perfil_id', current.perfil_id).order('id', { ascending: false }).limit(1);
    if (replacementError) return { error: replacementError };
    const replacement = replacements?.[0];
    if (replacement) {
      const dataMedicao = dateInSaoPaulo(replacement.registrado_em);
      const profilePayload = { ...Object.fromEntries(PROFILE_MEASURE_FIELDS.map((field) => [field, replacement[field]])), data_medicao: dataMedicao };
      const { error: profileError } = await db.owned(TABELA_PERFIS, userId).update(profilePayload).eq('id', current.perfil_id);
      if (profileError) return { error: profileError };
    }
  }

  const loaded = await loadProfiles(userId);
  if (loaded.error) return loaded;
  return { row: loaded.rows.find((profile) => Number(profile.id) === Number(current.perfil_id)), storage: 'supabase' };
}

export async function loadDiets(userId, profileId = null, isAdmin = false) {
  const foods = await loadFoods();
  if (foods.error) return foods;
  if (isOfflineMode()) {
    let rows = offlineDiets.filter((diet) => isAdmin || !diet.created_by || diet.created_by === userId).map((diet) => structuredClone(diet));
    if (profileId) {
      rows = rows.filter((diet) => Number(diet.perfil_id) === Number(profileId));
    }
    return { rows: rows.map((row) => enrichDietNutrition(row, foods.rows)), storage: 'memory' };
  }
  const db = await saudeDb();
  let query = db.ownedOrShared(TABELA_DIETAS, userId, { isAdmin })
    .select('id,slug,titulo,objetivo,duracao_dias,descricao,orientacoes_gerais,ritual_diario,dias,refeicoes,semanal,semana,alerta_ativo,observacoes,meta_calorias,perfil_id,source_file,created_at,updated_at')
    .order('created_at', { ascending: false });
  if (profileId) {
    query = query.eq('perfil_id', profileId);
  }
  const { data, error } = await query;
  if (error && isMissingTableError(error)) return { rows: [], storage: 'empty-fallback' };
  return error ? { error } : { rows: (data || []).map((row) => enrichDietNutrition(row, foods.rows)), storage: 'supabase' };
}

export async function setDietAlert(id, enabled, userId, isAdmin) {
  if (isOfflineMode()) {
    const row = offlineDiets.find(diet => Number(diet.id) === id && (isAdmin || diet.created_by === userId));
    if (!row) return { notFound: true };
    row.alerta_ativo = enabled;
    return { row: { id: row.id, alerta_ativo: enabled }, storage: 'memory' };
  }
  const db = await saudeDb();
  let query = db.owned(TABELA_DIETAS, userId, { isAdmin }).update({ alerta_ativo: enabled }).eq('id', id);
  const { data, error } = await query.select('id,alerta_ativo').maybeSingle();
  return error ? { error } : data ? { row: data, storage: 'supabase' } : { notFound: true };
}

export async function createDiet(payload, userId, isAdmin = false) {
  const owner = await mutationOwner(userId, payload.perfil_id, isAdmin);
  if (!owner.userId) return owner;
  userId = owner.userId;
  if (payload.perfil_id) {
    const ownedProfile = await requireSaudeProfileForWater(userId, payload.perfil_id);
    if (ownedProfile.error) return { error: ownedProfile.error };
    if (ownedProfile.notFound || ownedProfile.invalid) return { notFound: true };
  }
  payload = { ...payload, alerta_ativo: false };
  const slug = slugify(payload.titulo);
  if (isOfflineMode()) {
    const id = Math.max(0, ...offlineDiets.map((diet) => Number(diet.id) || 0)) + 1;
    const row = { id, slug, ...payload, created_by: userId, source_file: 'Cadastro manual' };
    offlineDiets.unshift(row);
    return { row: structuredClone(row), storage: 'memory' };
  }
  const db = await saudeDb();
  const { data, error } = await db.owned(TABELA_DIETAS, userId)
    .insert({ slug, ...payload, source_file: 'Cadastro manual', created_by: userId })
    .select('id,slug,titulo,objetivo,duracao_dias,descricao,orientacoes_gerais,ritual_diario,dias,refeicoes,semanal,semana,alerta_ativo,observacoes,meta_calorias,perfil_id,source_file,created_at,updated_at')
    .single();
  return error ? { error } : { row: data, storage: 'supabase' };
}

export async function updateDiet(id, payload, userId, isAdmin = false) {
  if (payload.perfil_id) {
    const ownedProfile = await requireSaudeProfileForWater(userId, payload.perfil_id, isAdmin);
    if (ownedProfile.error) return { error: ownedProfile.error };
    if (ownedProfile.notFound || ownedProfile.invalid) return { notFound: true };
  }
  if (isOfflineMode()) {
    const index = offlineDiets.findIndex((diet) => Number(diet.id) === id && (isAdmin || diet.created_by === userId));
    if (index < 0) return { notFound: true };
    offlineDiets[index] = { ...offlineDiets[index], ...payload, slug: slugify(payload.titulo) };
    return { row: structuredClone(offlineDiets[index]), storage: 'memory' };
  }
  const db = await saudeDb();
  let query = db.owned(TABELA_DIETAS, userId, { isAdmin })
    .update({ slug: slugify(payload.titulo), ...payload })
    .eq('id', id);
  const { data, error } = await query
    .select('id,slug,titulo,objetivo,duracao_dias,descricao,orientacoes_gerais,ritual_diario,dias,refeicoes,semanal,semana,alerta_ativo,observacoes,meta_calorias,perfil_id,source_file,created_at,updated_at')
    .maybeSingle();
  if (error) return { error };
  return data ? { row: data, storage: 'supabase' } : { notFound: true };
}

export async function deleteDiet(id, userId, isAdmin = false) {
  if (isOfflineMode()) {
    const previousLength = offlineDiets.length;
    offlineDiets = offlineDiets.filter((diet) => Number(diet.id) !== id || (!isAdmin && diet.created_by !== userId));
    return previousLength === offlineDiets.length ? { notFound: true } : { storage: 'memory' };
  }
  const db = await saudeDb();
  let query = db.owned(TABELA_DIETAS, userId, { isAdmin }).delete().eq('id', id);
  const { data, error } = await query.select('id').maybeSingle();
  if (error) return { error };
  return data ? { storage: 'supabase' } : { notFound: true };
}

export function apiRow(row) {
  return {
    id: row.id,
    categoria: row.categoria,
    protocolo: row.protocolo ?? null,
    item: row.item,
    porcao: row.porcao ?? row.porcao_equivalente,
  };
}

export async function loadNutritionRows() {
  if (isOfflineMode()) {
    return { rows: offlineNutritionRows.map((row) => ({ ...row })), storage: 'bundled-fallback' };
  }

  const db = await saudeDb();
  const { data, error } = await db.catalog(TABELA_NUTRICIONAL)
    .select('id,source_order,categoria,protocolo,item,porcao_equivalente')
    .order('source_order', { ascending: true });

  if (error && isMissingTableError(error)) {
    return { rows: bundledNutritionRows(), storage: 'bundled-fallback' };
  }
  if (error) return { error };

  return {
    storage: 'supabase',
    rows: (data || []).map(apiRow),
  };
}

export async function createNutritionRow(payload) {
  if (isOfflineMode()) {
    const nextId = Math.max(0, ...offlineNutritionRows.map((row) => Number(row.id) || 0)) + 1;
    const nextOrder = Math.max(0, ...offlineNutritionRows.map((row) => Number(row.source_order || row.id) || 0)) + 1;
    const row = { id: nextId, source_order: nextOrder, protocolo: null, ...payload };
    offlineNutritionRows.unshift(row);
    return { row: apiRow(row), storage: 'memory' };
  }

  const db = await saudeDb();
  const { data: latest, error: orderError } = await db.catalog(TABELA_NUTRICIONAL)
    .select('source_order')
    .order('source_order', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (orderError) return { error: orderError };

  const { data, error } = await db.catalog(TABELA_NUTRICIONAL)
    .insert({
      source_order: Number(latest?.source_order || 0) + 1,
      categoria: payload.categoria,
      protocolo: null,
      item: payload.item,
      porcao_equivalente: payload.porcao,
      source_file: 'Cadastro manual',
    })
    .select('id,categoria,protocolo,item,porcao_equivalente')
    .single();
  return error ? { error } : { row: apiRow(data), storage: 'supabase' };
}

export async function updateNutritionRow(id, payload) {
  if (isOfflineMode()) {
    const index = offlineNutritionRows.findIndex((row) => Number(row.id) === id);
    if (index < 0) return { notFound: true };
    offlineNutritionRows[index] = { ...offlineNutritionRows[index], ...payload };
    return { row: apiRow(offlineNutritionRows[index]), storage: 'memory' };
  }

  const db = await saudeDb();
  const { data, error } = await db.catalog(TABELA_NUTRICIONAL)
    .update({ categoria: payload.categoria, item: payload.item, porcao_equivalente: payload.porcao })
    .eq('id', id)
    .select('id,categoria,protocolo,item,porcao_equivalente')
    .maybeSingle();
  if (error) return { error };
  return data ? { row: apiRow(data), storage: 'supabase' } : { notFound: true };
}

export async function deleteNutritionRow(id) {
  if (isOfflineMode()) {
    const previousLength = offlineNutritionRows.length;
    offlineNutritionRows = offlineNutritionRows.filter((row) => Number(row.id) !== id);
    return previousLength === offlineNutritionRows.length ? { notFound: true } : { storage: 'memory' };
  }

  const db = await saudeDb();
  const { data, error } = await db.catalog(TABELA_NUTRICIONAL)
    .delete()
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error) return { error };
  return data ? { storage: 'supabase' } : { notFound: true };
}

export function foodApiRow(row) {
  const weight = Number(row.peso_referencia_g ?? row.peso_g);
  const scaled = (value) => Number.isFinite(weight) && weight > 0 && Number.isFinite(Number(value))
    ? Math.round((Number(value) * weight / 100) * 100) / 100
    : null;
  return {
    id: row.id,
    source_order: row.source_order,
    categoria: row.categoria,
    item: row.item,
    porcao: row.porcao ?? row.porcao_equivalente,
    peso_referencia_g: Number.isFinite(weight) ? weight : null,
    peso_unidade_g: foodUnitWeight(row),
    kcal_100g: Number(row.kcal_100g),
    proteina_100g: Number(row.proteina_100g),
    carboidrato_100g: Number(row.carboidrato_100g),
    gordura_100g: Number(row.gordura_100g),
    kcal_porcao: scaled(row.kcal_100g),
    proteina_porcao: scaled(row.proteina_100g),
    carboidrato_porcao: scaled(row.carboidrato_100g),
    gordura_porcao: scaled(row.gordura_100g),
    observacoes: row.observacoes || null,
    fonte_nutricional: row.fonte_nutricional || 'Cadastro manual',
  };
}

export async function loadFoods() {
  if (isOfflineMode()) return { rows: offlineFoods.map(foodApiRow), storage: 'bundled-fallback' };
  const db = await saudeDb();
  const columns = 'id,source_order,categoria,item,porcao_equivalente,peso_referencia_g,peso_unidade_g,kcal_100g,proteina_100g,carboidrato_100g,gordura_100g,observacoes,fonte_nutricional';
  let { data, error } = await db.catalog(TABELA_ALIMENTOS).select(columns).order('source_order', { ascending: true });
  if (error && ['42703', 'PGRST204'].includes(error.code)) {
    ({ data, error } = await db.catalog(TABELA_ALIMENTOS).select(columns.replace('peso_unidade_g,', '')).order('source_order', { ascending: true }));
  }
  if (error && isMissingTableError(error)) return { rows: bundledFoodRows().map(foodApiRow), storage: 'bundled-fallback' };
  return error ? { error } : { rows: (data || []).map(foodApiRow), storage: 'supabase' };
}

export async function createFood(payload) {
  if (isOfflineMode()) {
    const source_order = Math.max(0, ...offlineFoods.map((row) => Number(row.source_order) || 0)) + 1;
    const row = { id: source_order, source_order, ...payload };
    offlineFoods.unshift(row);
    return { row: foodApiRow(row), storage: 'memory' };
  }
  const db = await saudeDb();
  const { data, error } = await db.catalog(TABELA_ALIMENTOS).insert({
    categoria: payload.categoria, item: payload.item, porcao_equivalente: payload.porcao,
    peso_referencia_g: payload.peso_referencia_g, peso_unidade_g: payload.peso_unidade_g, kcal_100g: payload.kcal_100g,
    proteina_100g: payload.proteina_100g, carboidrato_100g: payload.carboidrato_100g,
    gordura_100g: payload.gordura_100g, observacoes: payload.observacoes,
    fonte_nutricional: payload.fonte_nutricional, source_file: 'Cadastro manual',
  }).select('id,source_order,categoria,item,porcao_equivalente,peso_referencia_g,peso_unidade_g,kcal_100g,proteina_100g,carboidrato_100g,gordura_100g,observacoes,fonte_nutricional').single();
  return error ? { error } : { row: foodApiRow(data), storage: 'supabase' };
}

export async function loadDietForNutritionEdit(id, userId, isAdmin) {
  if (isOfflineMode()) {
    const row = offlineDiets.find(diet => Number(diet.id) === id && (isAdmin || diet.created_by === userId));
    return row ? { row } : { notFound: true };
  }
  const db = await saudeDb();
  let query = db.owned(TABELA_DIETAS, userId, { isAdmin }).select('id,semanal,semana,refeicoes').eq('id', id);
  const { data, error } = await query.maybeSingle();
  return error ? { error } : data ? { row: data } : { notFound: true };
}

export function dietNutritionInputKey(item, foods) {
  const quantity = dietQuantity(item);
  const food = matchFoodForDietItem(item, foods);
  return JSON.stringify([food?.item || String(item.nome || '').trim(), Number(food?.id ?? item.alimento_id) || null,
    quantity ? [quantity.amount, quantity.unit] : String(item.quantidade || '').trim()]);
}

export async function saveDietWithNutrition(id, payload, body, auth) {
  const previous = id ? await loadDietForNutritionEdit(id, auth.user.id, auth.isAdmin) : { row: null };
  if (previous.error || previous.notFound) return previous;
  let actorId = auth.user.id;
  if (!id && payload.perfil_id) {
    const owner = await mutationOwner(actorId, payload.perfil_id, auth.isAdmin);
    if (!owner.userId) return owner;
    actorId = owner.userId;
  }
  const loaded = await loadFoods();
  if (loaded.error) return loaded;
  const foods = loaded.rows;
  const mealGroups = payload.semanal ? payload.semana.map(day => day.refeicoes) : [payload.refeicoes || []];
  for (const [dayIndex, meals] of mealGroups.entries()) for (const meal of meals) {
    const previousMeals = Boolean(previous.row?.semanal) === Boolean(payload.semanal)
      ? (payload.semanal ? previous.row?.semana?.[dayIndex]?.refeicoes : previous.row?.refeicoes)
      : [];
    const unchangedItems = [...(previousMeals?.find(entry => entry.tipo === meal.tipo)?.itens || [])];
    for (const [index, item] of meal.itens.entries()) {
      const food = matchFoodForDietItem(item, foods);
      if (item.alimento_id && !foods.some((entry) => Number(entry.id) === Number(item.alimento_id))) {
        return { invalid: 'O alimento selecionado não está mais no catálogo. Selecione novamente.' };
      }
      if (food) {
        const referenceNote = dietFoodReferenceNote(item, food);
        if (referenceNote && !item.observacao.includes(referenceNote)) {
          const note = [item.observacao, referenceNote].filter(Boolean).join('\n');
          if (note.length > 500) return { invalid: `Reduza a observação de "${item.nome}" para registrar a referência nutricional adotada.` };
          item.observacao = note;
        }
        item.alimento_id = Number(food.id); item.nome = food.item;
      }
      const customDestination = body.novo_alimento && body.novo_alimento_destino?.refeicao === meal.tipo && body.novo_alimento_destino?.indice === index && (!payload.semanal || body.novo_alimento_destino?.dia === dayIndex);
      if (item.quantidade_valor != null && !customDestination && (!food || nutritionForDietItem(item, foods).proteina == null)) {
        // Uma pendência importada não bloqueia a edição de outro item; novos valores continuam validados.
        const previousIndex = unchangedItems.findIndex(old => dietNutritionInputKey(old, foods) === dietNutritionInputKey(item, foods));
        if (previousIndex >= 0) {
          unchangedItems.splice(previousIndex, 1);
          continue;
        }
        const location = `${meal.titulo}${payload.semanal ? ` de ${DIET_WEEK[dayIndex]}` : ''}`;
        if (!food) return { invalid: `Vincule "${item.nome}" em ${location} a um alimento do catálogo nutricional.` };
        return { invalid: item.quantidade_unidade === 'un'
          ? `Cadastre o peso por unidade de "${food.item}" em ${location} para calcular essa quantidade em unidades.`
          : `Informe uma quantidade calculável para "${food.item}" em ${location}.` };
      }
    }
  }
  if (!body.novo_alimento) {
    const result = id ? await updateDiet(id, payload, auth.user.id, auth.isAdmin) : await createDiet(payload, actorId);
    return result.row ? { ...result, row: enrichDietNutrition(result.row, foods) } : result;
  }
  if (!auth.isAdmin) return { forbidden: true };
  const validation = validateFoodPayload(body.novo_alimento);
  if (validation.error) return { invalid: validation.error };
  const destination = body.novo_alimento_destino;
  const targetMeals = payload.semanal ? payload.semana[destination?.dia]?.refeicoes : payload.refeicoes;
  const meal = targetMeals?.find((entry) => entry.tipo === destination?.refeicao);
  const index = destination?.indice;
  if (!meal || !Number.isInteger(index) || index < 0 || index >= meal.itens.length) return { invalid: 'Destino do novo alimento inválido.' };
  const foodPayload = validation.data;
  meal.itens[index].nome = foodPayload.item;
  meal.itens[index].alimento_id = null;
  meal.itens[index].calorias = null;
  const reusedFood = matchFoodForDietItem({ nome: foodPayload.item }, foods);
  if (reusedFood) foodPayload.item = reusedFood.item;
  const candidate = reusedFood || { ...foodPayload, id: null };
  if (nutritionForDietItem({ ...meal.itens[index], nome: candidate.item, alimento_id: candidate.id }, [candidate]).proteina == null) {
    return { invalid: 'Informe o peso por unidade do novo alimento ou use gramas na quantidade da dieta.' };
  }
  if (isOfflineMode()) {
    const profile = offlineProfiles.find((entry) => Number(entry.id) === Number(payload.perfil_id) && (auth.isAdmin || entry.created_by === auth.user.id));
    const existing = id ? offlineDiets.find((entry) => Number(entry.id) === id && (auth.isAdmin || entry.created_by === auth.user.id)) : null;
    if (!profile || id && !existing) return { notFound: true };
    const existingFood = foods.find((entry) => entry.item.trim().toLowerCase() === foodPayload.item.toLowerCase());
    const order = Math.max(0, ...offlineFoods.map((entry) => Number(entry.source_order))) + 1;
    const newFood = existingFood || foodApiRow({ id: order, source_order: order, ...foodPayload });
    meal.itens[index] = { ...meal.itens[index], nome: newFood.item, alimento_id: Number(newFood.id) };
    const result = id ? await updateDiet(id, payload, auth.user.id, auth.isAdmin) : await createDiet(payload, actorId);
    if (!result.row) return result;
    if (!existingFood) offlineFoods.push({ id: order, source_order: order, ...foodPayload });
    return { ...result, food: newFood, row: enrichDietNutrition(result.row, [...foods, newFood]) };
  }
  const db = await saudeDb();
  const { data, error } = await db.rpc('save_saude_dieta_with_food', {
    p_id: id, p_actor: actorId, p_admin: auth.isAdmin,
    p_diet: { ...payload, refeicoes: targetMeals, dia_edicao: destination.dia, slug: slugify(payload.titulo) },
    p_food: foodPayload, p_meal: destination.refeicao, p_index: index,
  });
  if (error) return { error: { ...error, message: ['PGRST202', '42883'].includes(error.code)
    ? 'Aplique a migration de integração dos alimentos com as dietas antes de salvar pela opção Outros.' : error.message } };
  const food = foodApiRow(data.food);
  return { storage: 'supabase', food, row: enrichDietNutrition(data.row, [...foods.filter((entry) => Number(entry.id) !== Number(food.id)), food]) };
}

export async function updateFood(id, payload) {
  if (isOfflineMode()) {
    const index = offlineFoods.findIndex((row) => Number(row.id) === id);
    if (index < 0) return { notFound: true };
    offlineFoods[index] = { ...offlineFoods[index], ...payload };
    return { row: foodApiRow(offlineFoods[index]), storage: 'memory' };
  }
  const db = await saudeDb();
  const { data, error } = await db.catalog(TABELA_ALIMENTOS).update({
    categoria: payload.categoria, item: payload.item, porcao_equivalente: payload.porcao,
    peso_referencia_g: payload.peso_referencia_g, peso_unidade_g: payload.peso_unidade_g, kcal_100g: payload.kcal_100g,
    proteina_100g: payload.proteina_100g, carboidrato_100g: payload.carboidrato_100g,
    gordura_100g: payload.gordura_100g, observacoes: payload.observacoes,
    fonte_nutricional: payload.fonte_nutricional,
  }).eq('id', id)
    .select('id,source_order,categoria,item,porcao_equivalente,peso_referencia_g,peso_unidade_g,kcal_100g,proteina_100g,carboidrato_100g,gordura_100g,observacoes,fonte_nutricional').maybeSingle();
  return error ? { error } : data ? { row: foodApiRow(data), storage: 'supabase' } : { notFound: true };
}

export async function deleteFood(id) {
  if (isOfflineMode()) {
    const length = offlineFoods.length;
    offlineFoods = offlineFoods.filter((row) => Number(row.id) !== id);
    return length === offlineFoods.length ? { notFound: true } : { storage: 'memory' };
  }
  const db = await saudeDb();
  const { data, error } = await db.catalog(TABELA_ALIMENTOS).delete().eq('id', id).select('id').maybeSingle();
  return error ? { error } : data ? { storage: 'supabase' } : { notFound: true };
}

export async function accountExists(userId) {
  const db = await saudeDb();
  const { data, error } = await db.getAuthUserById(userId);
  return !error && Boolean(data?.user);
}
