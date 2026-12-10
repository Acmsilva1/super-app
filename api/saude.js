/** Saúde, camada de rota: autenticação, roteamento por método/recurso e respostas HTTP. */
import { whatsappWaterHandler } from '../lib/whatsappWater.js';
import { requireUser } from '../lib/auth.js';
import { saudeTreinosHandler } from '../lib/saudeTreinosHandler.js';
import { opcoesTabelaNutricional } from '../features/saude/service/tabelaNutricionalService.js';
import { json, readBody as readJsonBody } from '../lib/http.js';
import { RESOURCE_TABELA_NUTRICIONAL, RESOURCE_ALIMENTOS, RESOURCE_DIETAS, RESOURCE_PERFIS, RESOURCE_PERFIL_MEDIDAS, RESOURCE_CONSUMO_AGUA, RESOURCE_ALERTAS_AGENDA } from '../lib/saude/constants.js';
import { accountExists, isOfflineMode, requireSaudeProfileForWater, mutationOwner, deleteProfile, deleteWaterGoal, loadWater, saveWaterGoal, updateWaterProgress, loadAlertSchedule, saveAlertSchedule, loadProfiles, createProfile, updateProfile, updateProfileMeasurement, createWeightMeasurement, deleteProfileMeasurement, loadDiets, setDietAlert, deleteDiet, loadNutritionRows, createNutritionRow, updateNutritionRow, deleteNutritionRow, loadFoods, createFood, saveDietWithNutrition, updateFood, deleteFood } from '../lib/saude/service.js';
import { validateNutritionPayload, validateFoodPayload, parseId, validateWaterGoalPayload, validateWaterProgressPayload, validateDietPayload, validateProfilePayload, validateProfileMeasurementPayload, validateNewWeightPayload } from '../lib/saude/validation.js';

export const readBody = (req) => readJsonBody(req, { invalidValue: null });

export default async function handler(req, res) {
  if (req.query?.resource === 'whatsapp-water') return whatsappWaterHandler(req, res);
  if (req.method === 'GET' && req.query?.health === '1') {
    return json(res, 200, { ok: true, service: 'saude' });
  }

  const auth = await requireUser(req, { appId: 'saude' });
  if (!auth.ok) return json(res, auth.status, auth.data);
  if (req.query?.resource === 'treinos') return saudeTreinosHandler(req,res,{auth,resolveOwner:mutationOwner});

  if (!auth.isAdmin && [RESOURCE_TABELA_NUTRICIONAL, RESOURCE_ALIMENTOS].includes(req.query?.resource) && req.method !== 'GET') {
    return json(res, 403, { error: 'Somente o administrador pode alterar o catálogo compartilhado de alimentos.' });
  }

  if (req.method === 'GET') {
    if (req.query?.resource === RESOURCE_ALERTAS_AGENDA) {
      const profileId = parseId(req.query?.profile_id);
      if (!profileId) return json(res, 400, { error: 'Perfil invalido.' });
      if (auth.isAdmin && !isOfflineMode() && !process.env.SUPABASE_SERVICE_ROLE_KEY) {
        return json(res, 503, { error: 'A leitura master de Saúde requer SUPABASE_SERVICE_ROLE_KEY no servidor.' });
      }
      const result = await loadAlertSchedule(profileId, auth.user.id, auth.isAdmin);
      if (result.error) return json(res, 500, { error: 'Nao foi possivel carregar os agendamentos.' });
      if (result.notFound || result.invalid) return json(res, 404, { error: 'Perfil de saude nao encontrado.' });
      return json(res, 200, { resource: RESOURCE_ALERTAS_AGENDA, ...result });
    }
    if (req.query?.resource === RESOURCE_TABELA_NUTRICIONAL) {
      const result = await loadNutritionRows();
      if (result.error) return json(res, 500, { error: result.error.message });
      const options = opcoesTabelaNutricional(result.rows);
      return json(res, 200, {
        resource: 'tabelas-nutricionais',
        source: 'tabelas nutricionais dieta.xlsx',
        storage: result.storage,
        total: result.rows.length,
        ...options,
        rows: result.rows,
      });
    }
    if (req.query?.resource === RESOURCE_ALIMENTOS) {
      const result = await loadFoods();
      if (result.error) return json(res, 500, { error: result.error.message });
      const categorias = [...new Set(result.rows.map((row) => row.categoria).filter(Boolean))];
      return json(res, 200, { resource: RESOURCE_ALIMENTOS, storage: result.storage, admin_view: auth.isAdmin, total: result.rows.length, categorias, rows: result.rows });
    }
    if (req.query?.resource === RESOURCE_DIETAS) {
      const profileId = req.query?.profile_id ? parseId(req.query.profile_id) : null;
      if (req.query?.profile_id && !profileId) return json(res, 400, { error: 'Perfil invalido.' });
      if (profileId && !auth.isAdmin) {
        const ownedProfile = await requireSaudeProfileForWater(auth.user.id, profileId);
        if (ownedProfile.error) return json(res, 500, { error: ownedProfile.error.message });
        if (ownedProfile.notFound || ownedProfile.invalid) return json(res, 404, { error: 'Perfil de saude nao encontrado.' });
      }
      const result = await loadDiets(auth.user.id, profileId, auth.isAdmin);
      if (result.error) return json(res, 500, { error: result.error.message });
      const id = req.query?.id ? parseId(req.query.id) : null;
      if (req.query?.id && !id) return json(res, 400, { error: 'ID invalido.' });
      if (id) {
        const row = result.rows.find((diet) => Number(diet.id) === id);
        return row ? json(res, 200, { resource: RESOURCE_DIETAS, storage: result.storage, row }) : json(res, 404, { error: 'Dieta nao encontrada.' });
      }
      return json(res, 200, { resource: RESOURCE_DIETAS, storage: result.storage, total: result.rows.length, rows: result.rows });
    }
    if (req.query?.resource === RESOURCE_PERFIS) {
      if (auth.isAdmin && !isOfflineMode() && !process.env.SUPABASE_SERVICE_ROLE_KEY) {
        return json(res, 503, { error: 'A visualização master de Saúde requer SUPABASE_SERVICE_ROLE_KEY no servidor.' });
      }
      const result = await loadProfiles(auth.user.id, auth.isAdmin);
      if (result.error) return json(res, 500, { error: result.error.message });
      return json(res, 200, { resource: RESOURCE_PERFIS, storage: result.storage, admin_view: auth.isAdmin, total: result.rows.length, rows: result.rows });
    }
    if (req.query?.resource === RESOURCE_CONSUMO_AGUA) {
      const requestedProfileId = req.query?.profile_id == null ? null : parseId(req.query.profile_id);
      if (req.query?.profile_id != null && !requestedProfileId) return json(res, 400, { error: 'Perfil invalido.' });
      if (auth.isAdmin && !isOfflineMode() && !process.env.SUPABASE_SERVICE_ROLE_KEY) {
        return json(res, 503, { error: 'A leitura master de Saúde requer SUPABASE_SERVICE_ROLE_KEY no servidor.' });
      }
      const result = await loadWater(auth.user.id, requestedProfileId, {
        includeProfiles: req.query?.include_profiles !== '0', isAdmin: auth.isAdmin,
      });
      if (result.error) return json(res, 500, { error: result.error.message });
      if (result.notFound) return json(res, 404, { error: 'Perfil de saude nao encontrado.' });
      if (result.invalidProfile) return json(res, 400, { error: 'Perfil invalido.' });
      return json(res, 200, result);
    }

    return json(res, 200, {
      module: 'saude',
      status: 'ready',
      configured: true,
      pages: [
        { id: 'alimentos', title: 'Alimentos' },
        { id: 'tabela-nutricional', title: 'Tabela Nutricional' },
        { id: 'dietas', title: 'Dietas' },
        { id: 'perfis', title: 'Perfil' },
        { id: 'consumo-agua', title: 'Consumo de agua' },
      ],
      message: 'Módulo de Saúde disponível.',
    });
  }

  if (![RESOURCE_ALIMENTOS, RESOURCE_TABELA_NUTRICIONAL, RESOURCE_DIETAS, RESOURCE_PERFIS, RESOURCE_PERFIL_MEDIDAS, RESOURCE_CONSUMO_AGUA, RESOURCE_ALERTAS_AGENDA].includes(req.query?.resource)) {
    return json(res, 400, { error: 'Recurso invalido.' });
  }

  if (auth.isAdmin && !isOfflineMode() && !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return json(res, 503, { error: 'A administração de Saúde requer SUPABASE_SERVICE_ROLE_KEY no servidor.' });
  }

  if (req.query?.resource === RESOURCE_PERFIS && req.method === 'DELETE') {
    const body = readBody(req);
    if (!body) return json(res, 400, { error: 'JSON invalido.' });
    const id = parseId(body.id ?? req.query?.id);
    if (!id) return json(res, 400, { error: 'ID invalido.' });
    const result = await deleteProfile(id, auth.user.id, auth.isAdmin);
    if (result.error) return json(res, 500, { error: result.error.message });
    if (result.notFound) return json(res, 404, { error: 'Perfil nao encontrado.' });
    return json(res, 200, { ok: true, ...result });
  }

  if (req.query?.resource === RESOURCE_ALERTAS_AGENDA && req.method === 'POST') {
    const body = readBody(req);
    if (!body) return json(res, 400, { error: 'JSON invalido.' });
    const profileId = parseId(body.profile_id ?? req.query?.profile_id);
    if (!profileId) return json(res, 400, { error: 'Perfil invalido.' });
    const result = await saveAlertSchedule(profileId, body, auth.user.id, auth.isAdmin);
    if (result.error) {
      const code = String(result.error.code || 'BACKEND_ERROR').replace(/[^A-Z0-9_-]/gi, '').slice(0, 32) || 'BACKEND_ERROR';
      const messages = {
        '23503': 'O perfil ou a dieta selecionada não está mais disponível. Atualize os dados e tente novamente.',
        '23514': 'O intervalo escolhido não é aceito pelo banco. Atualize a tela e selecione de 1 a 12 horas.',
        '42501': 'O banco recusou a gravação por falta de permissão. Código de suporte: 42501.',
      };
      const error = result.error;
      const diagnostic = JSON.stringify({
        type: typeof error,
        constructor: error?.constructor?.name || null,
        keys: error && (typeof error === 'object' || typeof error === 'function')
          ? Object.keys(error).slice(0, 12)
          : [],
        name: error?.name || null,
        message: error?.message || (typeof error === 'string' ? error : null),
        status: error?.status ?? error?.statusCode ?? null,
        responseStatus: result.status ?? null,
        responseStatusText: result.statusText || null,
      })
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
        .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[token]')
        .replace(/https?:\/\/[^\s?]+\?[^\s]+/gi, '[url]')
        .slice(0, 180);
      console.error(`[saude] Falha ao salvar agendamentos. Código: ${code}; diagnóstico: ${diagnostic}`);
      return json(res, 500, {
        error: messages[code] || `Não foi possível salvar os agendamentos. Código de suporte: ${code}.`,
        code,
      });
    }
    if (result.notFound || result.invalid) return json(res, 404, { error: 'Perfil de saude nao encontrado.' });
    if (result.dietNotFound) return json(res, 404, { error: 'A dieta selecionada nao pertence a este perfil.' });
    if (result.validationError) return json(res, 400, { error: result.validationError });
    return json(res, 200, { resource: RESOURCE_ALERTAS_AGENDA, ...result });
  }

  if (req.query?.resource === RESOURCE_CONSUMO_AGUA && req.method === 'POST') {
    const body = readBody(req);
    if (!body) return json(res, 400, { error: 'JSON invalido.' });
    const validation = validateWaterGoalPayload(body);
    if (validation.error) return json(res, 400, { error: validation.error });
    const result = await saveWaterGoal(validation.data, auth.user.id, auth.isAdmin);
    if (result.error) return json(res, 500, { error: result.error.message });
    if (result.notFound) return json(res, 404, { error: 'Perfil de saude nao encontrado.' });
    if (result.conflict) return json(res, 409, { error: 'A meta nao pode ser menor que a quantidade ja realizada hoje.' });
    return json(res, 200, result);
  }

  if (req.query?.resource === RESOURCE_CONSUMO_AGUA && req.method === 'PATCH') {
    const body = readBody(req);
    if (!body) return json(res, 400, { error: 'JSON invalido.' });
    const validation = validateWaterProgressPayload(body);
    if (validation.error) return json(res, 400, { error: validation.error });
    const result = await updateWaterProgress(validation.data, auth.user.id, auth.isAdmin);
    if (result.error) return json(res, 500, { error: result.error.message });
    if (result.notFound) return json(res, 404, { error: 'Crie uma meta de agua antes de registrar o consumo.' });
    if (result.conflict) return json(res, 409, { error: 'Este check-in já foi utilizado com outros dados. Atualize o acompanhamento.' });
    return json(res, 200, result);
  }

  if (req.query?.resource === RESOURCE_CONSUMO_AGUA && req.method === 'DELETE') {
    const body = readBody(req);
    if (!body) return json(res, 400, { error: 'JSON invalido.' });
    if (body.action !== 'delete-goal') return json(res, 400, { error: 'Acao invalida.' });
    const profileId = parseId(body.profile_id ?? req.query?.profile_id);
    if (!profileId) return json(res, 400, { error: 'Perfil invalido.' });
    const result = await deleteWaterGoal(profileId, auth.user.id, auth.isAdmin);
    if (result.error) return json(res, 500, { error: result.error.message });
    if (result.notFound) return json(res, 404, { error: 'Meta de agua nao encontrada.' });
    return json(res, 200, result);
  }

  if (req.query?.resource === RESOURCE_PERFIS && (req.method === 'POST' || req.method === 'PATCH')) {
    const body = readBody(req);
    if (!body) return json(res, 400, { error: 'JSON invalido.' });
    const validation = validateProfilePayload(body);
    if (validation.error) return json(res, 400, { error: validation.error });
    if (req.method === 'POST') {
      let ownerId = auth.user.id;
      if (body.user_id && body.user_id !== auth.user.id) {
        if (!auth.isAdmin) return json(res, 403, { error: 'Somente o administrador pode criar um perfil para outra conta.' });
        if (typeof body.user_id !== 'string' || body.user_id.length > 128) return json(res, 400, { error: 'Conta invalida.' });
        if (!isOfflineMode()) {
          if (!await accountExists(body.user_id)) return json(res, 400, { error: 'Conta nao encontrada.' });
        }
        ownerId = body.user_id;
      }
      const result = await createProfile(validation.data, ownerId);
      if (result.error) return json(res, 500, { error: result.error.message });
      return json(res, 201, result);
    }
    const id = parseId(body.id ?? req.query?.id);
    if (!id) return json(res, 400, { error: 'ID invalido.' });
    const result = await updateProfile(id, validation.data, auth.user.id, auth.isAdmin);
    if (result.error) return json(res, 500, { error: result.error.message });
    if (result.notFound) return json(res, 404, { error: 'Perfil nao encontrado.' });
    return json(res, 200, result);
  }

  if (req.query?.resource === RESOURCE_PERFIL_MEDIDAS && req.method === 'POST') {
    const body = readBody(req);
    if (!body) return json(res, 400, { error: 'JSON invalido.' });
    const validation = validateNewWeightPayload(body);
    if (validation.error) return json(res, 400, { error: validation.error });
    const result = await createWeightMeasurement(validation.data, auth.user.id, auth.isAdmin);
    if (result.error) return json(res, 500, { error: result.error.message });
    if (result.notFound) return json(res, 404, { error: 'Perfil nao encontrado.' });
    return json(res, 201, result);
  }

  if (req.query?.resource === RESOURCE_PERFIL_MEDIDAS && req.method === 'PATCH') {
    const body = readBody(req);
    if (!body) return json(res, 400, { error: 'JSON invalido.' });
    const id = parseId(body.id ?? req.query?.id);
    if (!id) return json(res, 400, { error: 'ID invalido.' });
    const validation = validateProfileMeasurementPayload(body);
    if (validation.error) return json(res, 400, { error: validation.error });
    const result = await updateProfileMeasurement(id, validation.data, auth.user.id, auth.isAdmin);
    if (result.error) return json(res, 500, { error: result.error.message });
    if (result.notFound) return json(res, 404, { error: 'Medicao nao encontrada.' });
    return json(res, 200, result);
  }

  if (req.query?.resource === RESOURCE_PERFIL_MEDIDAS && req.method === 'DELETE') {
    const body = readBody(req);
    if (!body) return json(res, 400, { error: 'JSON invalido.' });
    const id = parseId(body.id ?? req.query?.id);
    if (!id) return json(res, 400, { error: 'ID invalido.' });
    const result = await deleteProfileMeasurement(id, auth.user.id, auth.isAdmin);
    if (result.error) return json(res, 500, { error: result.error.message });
    if (result.notFound) return json(res, 404, { error: 'Medicao nao encontrada.' });
    return json(res, 200, { ok: true, ...result });
  }

  if (req.query?.resource === RESOURCE_DIETAS && req.method === 'PATCH' && readBody(req)?.action === 'alerta') {
    const body = readBody(req);
    const id = parseId(body.id);
    if (!id || typeof body.alerta_ativo !== 'boolean') return json(res, 400, { error: 'Informe a dieta e o estado do alerta.' });
    const result = await setDietAlert(id, body.alerta_ativo, auth.user.id, auth.isAdmin);
    if (result.error) return json(res, 500, { error: result.error.message });
    if (result.notFound) return json(res, 404, { error: 'Dieta não encontrada.' });
    return json(res, 200, result);
  }

  if (req.query?.resource === RESOURCE_DIETAS && (req.method === 'POST' || req.method === 'PATCH')) {
    const body = readBody(req);
    if (!body) return json(res, 400, { error: 'JSON invalido.' });
    const isCreate = req.method === 'POST';
    const validation = validateDietPayload(body, isCreate);
    if (validation.error) return json(res, 400, { error: validation.error });
    const id = isCreate ? null : parseId(body.id ?? req.query?.id);
    if (!isCreate && !id) return json(res, 400, { error: 'ID invalido.' });
    const result = await saveDietWithNutrition(id, validation.data, body, auth);
    if (result.invalid) return json(res, 400, { error: result.invalid });
    if (result.forbidden) return json(res, 403, { error: 'Somente o administrador pode cadastrar um novo alimento no catálogo.' });
    if (result.error) return json(res, 500, { error: result.error.message });
    if (result.notFound) return json(res, 404, { error: 'Dieta nao encontrada.' });
    return json(res, isCreate ? 201 : 200, result);
  }

  if (req.query?.resource === RESOURCE_DIETAS && req.method === 'DELETE') {
    const body = readBody(req);
    if (!body) return json(res, 400, { error: 'JSON invalido.' });
    const id = parseId(body.id ?? req.query?.id);
    if (!id) return json(res, 400, { error: 'ID invalido.' });
    const result = await deleteDiet(id, auth.user.id, auth.isAdmin);
    if (result.error) return json(res, 500, { error: result.error.message });
    if (result.notFound) return json(res, 404, { error: 'Dieta nao encontrada.' });
    return json(res, 200, { ok: true, ...result });
  }

  if (req.query?.resource === RESOURCE_TABELA_NUTRICIONAL && (req.method === 'POST' || req.method === 'PATCH')) {
    const body = readBody(req);
    if (!body) return json(res, 400, { error: 'JSON invalido.' });
    const validation = validateNutritionPayload(body);
    if (validation.error) return json(res, 400, { error: validation.error });

    if (req.method === 'POST') {
      const result = await createNutritionRow(validation.data);
      if (result.error) return json(res, 500, { error: result.error.message });
      return json(res, 201, result);
    }

    const id = parseId(body.id ?? req.query?.id);
    if (!id) return json(res, 400, { error: 'ID invalido.' });
    const result = await updateNutritionRow(id, validation.data);
    if (result.error) return json(res, 500, { error: result.error.message });
    if (result.notFound) return json(res, 404, { error: 'Item nao encontrado.' });
    return json(res, 200, result);
  }

  if (req.query?.resource === RESOURCE_ALIMENTOS && (req.method === 'POST' || req.method === 'PATCH')) {
    const body = readBody(req);
    if (!body) return json(res, 400, { error: 'JSON inválido.' });
    const validation = validateFoodPayload(body);
    if (validation.error) return json(res, 400, { error: validation.error });
    if (req.method === 'POST') {
      const result = await createFood(validation.data);
      if (result.error) return json(res, 500, { error: result.error.message });
      return json(res, 201, result);
    }
    const id = parseId(body.id ?? req.query?.id);
    if (!id) return json(res, 400, { error: 'ID inválido.' });
    const result = await updateFood(id, validation.data);
    if (result.error) return json(res, 500, { error: result.error.message });
    if (result.notFound) return json(res, 404, { error: 'Alimento não encontrado.' });
    return json(res, 200, result);
  }

  if (req.query?.resource === RESOURCE_TABELA_NUTRICIONAL && req.method === 'DELETE') {
    const body = readBody(req);
    if (!body) return json(res, 400, { error: 'JSON invalido.' });
    const id = parseId(body.id ?? req.query?.id);
    if (!id) return json(res, 400, { error: 'ID invalido.' });
    const result = await deleteNutritionRow(id);
    if (result.error) return json(res, 500, { error: result.error.message });
    if (result.notFound) return json(res, 404, { error: 'Item nao encontrado.' });
    return json(res, 200, { ok: true, ...result });
  }

  if (req.query?.resource === RESOURCE_ALIMENTOS && req.method === 'DELETE') {
    const body = readBody(req);
    if (!body) return json(res, 400, { error: 'JSON inválido.' });
    const id = parseId(body.id ?? req.query?.id);
    if (!id) return json(res, 400, { error: 'ID inválido.' });
    const result = await deleteFood(id);
    if (result.error) return json(res, 500, { error: result.error.message });
    if (result.notFound) return json(res, 404, { error: 'Alimento não encontrado.' });
    return json(res, 200, { ok: true, ...result });
  }

  res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
  return json(res, 405, { error: 'Method Not Allowed' });
}
