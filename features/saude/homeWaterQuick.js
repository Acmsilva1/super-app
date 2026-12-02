import {WATER_AMOUNTS_ML,validWaterAmount,waterAmountLabel} from './service/waterIntakeService.js';
import { showAppConfirmation } from '../../lib/uiConfirmation.js';
import {
  isLocalWaterStorageMode,
  loadLocalWater,
  migrateLocalWaterDataToHealthProfiles,
  updateLocalWaterProgress,
  waterDateInSaoPaulo,
} from './service/consumoAguaLocalService.js';
import {
  readWaterSnapshot,
  waterEntryForToday,
  writeWaterSnapshot,
} from './homeWaterQuickCache.js';
import {
  refreshWaterVictoryPresentation,
  removeWaterCelebration,
  renderWaterDropHtml,
  stopWaterDropMotion,
  WATER_DROP_STYLES,
  waterIntakePercent,
} from './waterDropVisual.js?v=2026-10-13-water-ml-v1';

const STYLE_ID = 'home-water-quick-styles-v14';
const HOME_WATER_LAST_PROFILE_KEY = 'superapp:home-water-quick:last-profile-id';

function readLastProfileId() {
  try {
    const id = Number(localStorage.getItem(HOME_WATER_LAST_PROFILE_KEY));
    return Number.isFinite(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

function writeLastProfileId(profileId) {
  try {
    if (profileId != null && profileId !== '') {
      localStorage.setItem(HOME_WATER_LAST_PROFILE_KEY, String(profileId));
    }
  } catch {
    /* storage indisponível */
  }
}

function resolveInitialProfileId(profiles) {
  if (!profiles.length) return null;
  const validIds = new Set(profiles.map((profile) => Number(profile.id)));
  const cached = readLastProfileId();
  if (cached != null && validIds.has(cached)) return cached;
  const saudeMeta = globalThis.superApp?.uiState?.checkpoint?.appMeta?.saude
    || globalThis.superApp?.uiState?.appMeta?.saude;
  const fromCheckpoint = Number(saudeMeta?.selectedProfileId);
  if (Number.isFinite(fromCheckpoint) && validIds.has(fromCheckpoint)) return fromCheckpoint;
  if (profiles.length === 1) return Number(profiles[0].id);
  return null;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function ensureStyles() {
  document.querySelectorAll('[id^="home-water-quick-styles"]').forEach((node) => {
    if (node.id !== STYLE_ID) node.remove();
  });
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = `
    .home-water-quick-overlay { position: fixed; inset: 0; z-index: 1300; display: grid; place-items: end center; padding: max(.65rem, env(safe-area-inset-top)) .65rem max(.65rem, env(safe-area-inset-bottom)); background: rgba(2, 6, 23, .78); backdrop-filter: blur(5px); }
    @media (min-width: 520px) { .home-water-quick-overlay { place-items: center; padding: 1rem; } }
    .home-water-quick-modal { width: min(100%, 22rem); max-height: min(88dvh, 36rem); overflow: auto; padding: 1rem; border: 1px solid rgba(56, 189, 248, .35); border-radius: 1.1rem; background: radial-gradient(circle at 15% 0%, rgba(14, 165, 233, .12), transparent 15rem), #0f172a; color: #e5eef5; box-shadow: 0 24px 70px rgba(0, 0, 0, .55); font-family: Montserrat, Arial, sans-serif; }
    .home-water-quick-modal__header { display: flex; align-items: flex-start; justify-content: space-between; gap: .75rem; margin-bottom: .85rem; }
    .home-water-quick-modal__header h3 { margin: 0; font-size: 1.05rem; }
    .home-water-quick-modal__header p { margin: .25rem 0 0; color: #9fb0c3; font-size: .78rem; line-height: 1.4; }
    .home-water-quick-close { width: 2.4rem; height: 2.4rem; border: 1px solid #334155; border-radius: .65rem; background: #162238; color: #e5eef5; cursor: pointer; }
    .home-water-quick-field { display: grid; gap: .35rem; margin-bottom: .65rem; }
    .home-water-quick-field label { font-size: .72rem; font-weight: 700; color: #9fb0c3; }
    .home-water-quick-field input, .home-water-quick-field select { min-height: 2.65rem; padding: .6rem .75rem; border: 1px solid #334155; border-radius: .7rem; background: #0b1324; color: #e5eef5; font: inherit; }
    .home-water-quick-checks { display: grid; grid-template-columns: repeat(auto-fill, minmax(2.35rem, 1fr)); gap: .45rem; margin: .65rem 0 .25rem; }
    .home-water-quick-check { aspect-ratio: 1; min-height: 2.35rem; display: grid; place-items: center; border: 1px solid #334155; border-radius: .55rem; background: #0b1324; color: #718399; font-size: .72rem; cursor: pointer; transition: transform .15s ease, border-color .15s ease, background .15s ease; }
    ${WATER_DROP_STYLES}
    .home-water-quick-check[aria-pressed="true"] { border-color: #38bdf8; background: linear-gradient(135deg, #0369a1, #0ea5e9); color: #fff; }
    .home-water-quick-check:disabled { opacity: .5; cursor: not-allowed; }
    .home-water-quick-actions { display: flex; flex-wrap: wrap; gap: .5rem; justify-content: flex-end; margin-top: .75rem; }
    .home-water-quick-btn { min-height: 2.5rem; padding: .55rem .85rem; border: 1px solid #334155; border-radius: .7rem; background: #162238; color: #e5eef5; font: inherit; font-size: .82rem; font-weight: 700; cursor: pointer; }
    .home-water-quick-btn--primary { border-color: #38bdf8; background: linear-gradient(135deg, #0369a1, #0ea5e9); color: #fff; }
    .home-water-quick-btn--block { width: 100%; justify-content: center; }
    .home-water-quick-overlay { cursor: pointer; }
    .home-water-quick-modal { cursor: default; }
    .home-water-quick-notice { margin: 0 0 .75rem; padding: .65rem .75rem; border-radius: .65rem; font-size: .78rem; line-height: 1.45; }
    .home-water-quick-notice--error { border: 1px solid rgba(248, 113, 113, .45); background: rgba(127, 29, 29, .25); color: #fecaca; }
    .home-water-quick-notice--info { border: 1px solid rgba(56, 189, 248, .35); background: rgba(12, 42, 65, .45); color: #bae6fd; }
    .home-water-quick-status { font-size: .82rem; color: #67e8f9; font-weight: 700; margin-bottom: .35rem; }
    .home-water-quick-loading-drop .saude-water-drop__percent { visibility: hidden; }
  `;
}

async function requestWater(method, payload) {
  if (isLocalWaterStorageMode()) {
    if (method === 'GET') return loadLocalWater(undefined, undefined, payload?.profile_id);
    if (method === 'PATCH') return updateLocalWaterProgress(payload);
    throw new Error('Operação local de consumo de água não suportada.');
  }
  const params = new URLSearchParams({ resource: 'consumo-agua' });
  if (method === 'GET' && payload?.profile_id) params.set('profile_id', String(payload.profile_id));
  if (method === 'GET') params.set('include_profiles', '0');
  const response = await fetch(`/api/saude?${params}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(payload && method !== 'GET' ? { body: JSON.stringify(payload) } : {}),
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Não foi possível atualizar o consumo de água.');
  return data;
}

async function loadHealthProfiles() {
  const response = await fetch('/api/saude?resource=perfis', { cache: 'no-store' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Não foi possível carregar os perfis de saúde.');
  const rows = Array.isArray(data.rows) ? data.rows : [];
  if (isLocalWaterStorageMode() && rows.length) migrateLocalWaterDataToHealthProfiles(rows);
  return rows;
}

function applyWaterState(state, data) {
  if (!data || typeof data !== 'object') return;
  if (Array.isArray(data.profiles)) state.profiles = data.profiles;
  if ('config' in data) state.config = data.config || null;
  if ('today' in data) {
    state.today = data.today ? { ...(state.today || {}), ...data.today } : null;
  }
}

function renderProfileField(state, { pickStep = false } = {}) {
  const selected = state.profileId != null ? String(state.profileId) : '';
  const placeholder = pickStep
    ? '<option value="">Selecione o perfil</option>'
    : '';
  return `<div class="home-water-quick-field">
    <label for="home-water-profile-select">${pickStep ? 'De quem é o consumo de água?' : 'Perfil'}</label>
    <select id="home-water-profile-select" ${pickStep ? 'data-home-water-pick' : 'data-home-water-profile'} required${state.busy || state.waterPatchInFlight ? ' disabled' : ''}>
      ${placeholder}${state.profiles.map((p) => `<option value="${escapeHtml(p.id)}"${String(p.id) === selected ? ' selected' : ''}>${escapeHtml(p.nome)}</option>`).join('')}
    </select>
  </div>`;
}

function syncHomeWaterQuickDom(overlay, state, { animateFillFrom = null, enableChecks = true, skipWaterDrop = false } = {}) {
  if (!state.today) return Promise.resolve();
  const completed = state.today.realizado_ml >= state.today.meta_ml;
  overlay.querySelectorAll('[data-water-amount]').forEach((btn) => {
    btn.disabled=state.busy || state.waterPatchInFlight;

  });
  const status = overlay.querySelector('[data-water-status]');
  if (status) {
    status.textContent = completed
      ? 'Meta do dia concluída!'
      : `${state.today.realizado_ml} de ${state.today.meta_ml} ml hoje`;
  }
  if (skipWaterDrop) return Promise.resolve();
  return refreshWaterVictoryPresentation(document.body, overlay, state.today, state.profileId, animateFillFrom != null ? { animateFillFrom } : {});
}

function renderChecks(state) {
  return WATER_AMOUNTS_ML.map(amount=>`<button type="button" class="home-water-quick-check" data-water-amount="${amount}" aria-label="Registrar ${waterAmountLabel(amount)}" ${!state.today || state.busy || state.waterPatchInFlight?'disabled':''} style="width:auto;height:auto;border:0;background:transparent;display:flex;flex-direction:column;align-items:center"><svg viewBox="0 0 48 60" width="38" height="48" aria-hidden="true"><path d="M24 2C20 12 4 26 4 38a20 20 0 0 0 40 0C44 26 28 12 24 2Z" fill="#22d3ee" stroke="#0891b2" stroke-width="2"/></svg><strong>${waterAmountLabel(amount)}</strong></button>`).join('');
}

function renderModalBody(state, { launchSaude } = {}) {
  if (state.loadingProfiles || (state.busy && !state.today)) {
    return `
      ${state.profiles.length ? renderProfileField(state) : ''}
      <p class="home-water-quick-status" role="status">Carregando consumo de água…</p>
      <div class="home-water-quick-checks" data-water-checks>${renderChecks(state)}</div>
      <div class="home-water-quick-loading-drop" aria-hidden="true">${renderWaterDropHtml(null)}</div>`;
  }
  if (!state.profiles.length) {
    return `
      <p class="home-water-quick-notice home-water-quick-notice--info">Crie um perfil em Saúde para registrar água.</p>
      <div class="home-water-quick-actions">
        <button type="button" class="home-water-quick-btn" data-action="close">Fechar</button>
        ${typeof launchSaude === 'function' ? '<button type="button" class="home-water-quick-btn home-water-quick-btn--primary" data-action="open-saude">Abrir Saúde</button>' : ''}
      </div>`;
  }

  if (state.step === 'choose-profile') {
    return `
      ${state.error ? `<p class="home-water-quick-notice home-water-quick-notice--error" role="alert">${escapeHtml(state.error)}</p>` : ''}
      <p class="home-water-quick-notice home-water-quick-notice--info">Escolha o perfil de saúde antes de registrar o consumo.</p>
      ${renderProfileField(state, { pickStep: true })}
      <div class="home-water-quick-actions">
        <button type="button" class="home-water-quick-btn" data-action="close">Cancelar</button>
        <button type="button" class="home-water-quick-btn home-water-quick-btn--primary" data-action="confirm-profile"${state.busy ? ' disabled' : ''}>Continuar</button>
      </div>`;
  }

  const profileSelect = renderProfileField(state);

  if (!state.config) {
    return `
      ${state.error ? `<p class="home-water-quick-notice home-water-quick-notice--error" role="alert">${escapeHtml(state.error)}</p>` : ''}
      ${profileSelect}
      <p class="home-water-quick-notice home-water-quick-notice--info">Configure a meta diária deste perfil em Saúde para registrar água.</p>
      ${typeof launchSaude === 'function' ? '<button type="button" class="home-water-quick-btn home-water-quick-btn--primary home-water-quick-btn--block" data-action="open-saude">Abrir Saúde</button>' : ''}`;
  }

  if (!state.today) {
    return `<p class="home-water-quick-notice home-water-quick-notice--error" role="alert">Não foi possível carregar o registro de hoje.</p>`;
  }

  const complete = state.today.realizado_ml >= state.today.meta_ml;
  const profileName = state.profiles.find((p) => Number(p.id) === Number(state.profileId))?.nome || 'Perfil';

  return `
    ${state.error ? `<p class="home-water-quick-notice home-water-quick-notice--error" role="alert">${escapeHtml(state.error)}</p>` : ''}
    ${profileSelect}
    <p class="home-water-quick-status" data-water-status>${complete ? 'Meta do dia concluída!' : `${state.today.realizado_ml} de ${state.today.meta_ml} ml hoje`}</p>
    <p style="margin:0;color:#9fb0c3;font-size:.76rem;">${escapeHtml(profileName)} · ${escapeHtml(state.config.nome)}</p>
    <div class="home-water-quick-checks" data-water-checks>${renderChecks(state)}</div>
    ${renderWaterDropHtml(state.today)}
    ${typeof launchSaude === 'function' ? `<div class="home-water-quick-actions"><button type="button" class="home-water-quick-btn home-water-quick-btn--block" data-action="open-saude">Detalhes em Saúde</button></div>` : ''}`;
}

function paintModal(modalRoot, state, options) {
  stopWaterDropMotion(modalRoot);
  const subtitle = state.step === 'choose-profile'
    ? 'Selecione para quem deseja registrar a água.'
    : 'Registre o volume que você bebeu agora.';
  modalRoot.innerHTML = `
    <div class="home-water-quick-modal" role="dialog" aria-modal="true" aria-labelledby="home-water-quick-title">
      <div class="home-water-quick-modal__header">
        <div>
          <h3 id="home-water-quick-title">Consumo de água</h3>
          <p>${subtitle}</p>
        </div>
        <button type="button" class="home-water-quick-close" data-action="close" aria-label="Fechar"><i class="fas fa-xmark"></i></button>
      </div>
      ${renderModalBody(state, options)}
    </div>`;
  if (state.step === 'active' && state.today) {
    requestAnimationFrame(() => {
      refreshWaterVictoryPresentation(document.body, modalRoot, state.today, state.profileId);
    });
  }
}

async function reloadWaterState(state) {
  if (state.profileId == null || state.profileId === '') {
    throw new Error('Selecione um perfil de saúde.');
  }
  state.error = null;
  const data = await requestWater('GET', { profile_id: state.profileId });
  applyWaterState(state, data);
}

function renderSignature(state) {
  return JSON.stringify([
    state.step,
    state.profileId,
    state.profiles.map((profile) => [profile.id, profile.nome]),
    state.config,
    state.today && [state.today.realizado_ml, state.today.meta_ml],
    state.error,
  ]);
}

function persistSnapshot(state) {
  if (!state.profiles.length) return;
  const snapshot = state.snapshot;
  snapshot.profiles = state.profiles.map((profile) => ({ id: Number(profile.id), nome: String(profile.nome) }));
  const profileIds = new Set(snapshot.profiles.map((profile) => profile.id));
  if (state.profileId != null) snapshot.profileId = Number(state.profileId);
  for (const key of Object.keys(snapshot.entries)) {
    if (!profileIds.has(Number(key))) delete snapshot.entries[key];
  }
  if (state.profileId != null && state.config && state.today) {
    snapshot.entries[Number(state.profileId)] = {
      config: { ...state.config },
      today: { ...state.today, data: state.today.data || waterDateInSaoPaulo() },
    };
  }
  writeWaterSnapshot(snapshot);
}

export async function openHomeWaterQuickModal(options = {}) {
  ensureStyles();
  document.querySelector('.home-water-quick-overlay')?.remove();

  const overlay = document.createElement('div');
  overlay.className = 'home-water-quick-overlay';
  overlay.dataset.homeWaterQuickOverlay = '';
  document.body.appendChild(overlay);

  const state = {
    step: 'active',
    loadingProfiles: true,
    profiles: [],
    profileId: null,
    config: null,
    today: null,
    busy: false,
    waterPatchInFlight: false,
    pendingCheckin: null,
    mutations: 0,
    hydration: 0,
    snapshot: readWaterSnapshot(),
    error: null,
  };

  const close = () => {
    state.hydration += 1;
    removeWaterCelebration(overlay);
    removeWaterCelebration(document.body);
    overlay.remove();
  };

  const refresh = async () => {
    paintModal(overlay, state, options);
  };

  /**
   * Atualiza perfis e consumo em segundo plano sobre o que já está na tela.
   * Resposta anterior a um registro feito nesta abertura não sobrescreve o total.
   */
  const hydrate = async ({ withProfiles = true } = {}) => {
    const token = ++state.hydration;
    const profileId = state.profileId;
    const mutationsAtStart = state.mutations;
    const [profilesResult, waterResult] = await Promise.allSettled([
      withProfiles ? loadHealthProfiles() : Promise.resolve(null),
      requestWater('GET', { profile_id: profileId }),
    ]);
    if (!overlay.isConnected || token !== state.hydration || String(state.profileId) !== String(profileId)) return;

    const before = renderSignature(state);
    let profileGone = false;
    if (profilesResult.status === 'fulfilled' && Array.isArray(profilesResult.value)) {
      state.profiles = profilesResult.value;
      profileGone = !state.profiles.some((profile) => Number(profile.id) === Number(profileId));
    }
    if (profileGone) {
      state.profileId = null;
      state.config = null;
      state.today = null;
      const nextProfileId = resolveInitialProfileId(state.profiles);
      if (nextProfileId != null) {
        await openProfileTracker(nextProfileId, { useCache: false });
        return;
      }
      state.step = 'choose-profile';
      persistSnapshot(state);
      await refresh();
      return;
    }

    let confirmed = false;
    if (waterResult.status === 'fulfilled') {
      const stale = state.mutations !== mutationsAtStart || state.waterPatchInFlight;
      const data = { ...waterResult.value };
      if (stale) delete data.today;
      applyWaterState(state, data);
      confirmed = !stale;
    }
    if (confirmed) persistSnapshot(state);
    if (renderSignature(state) !== before) await refresh();
  };

  const openProfileTracker = async (profileId, { useCache = true } = {}) => {
    const previousProfileId = state.profileId;
    if (String(previousProfileId) !== String(profileId)) {
      removeWaterCelebration(document.body);
      removeWaterCelebration(overlay);
    }
    state.profileId = profileId;
    state.config = null;
    state.today = null;
    state.error = null;
    state.step = 'active';
    const cached = useCache ? waterEntryForToday(state.snapshot.entries[Number(profileId)]) : null;
    if (cached) {
      state.config = { ...cached.config };
      state.today = { ...cached.today };
      state.busy = false;
      writeLastProfileId(profileId);
      await refresh();
      hydrate({ withProfiles: false }).catch(() => {});
      return;
    }
    state.busy = true;
    await refresh();
    try {
      await reloadWaterState(state);
      writeLastProfileId(state.profileId);
      persistSnapshot(state);
    } catch (error) {
      state.error = error instanceof Error ? error.message : 'Não foi possível carregar o consumo de água.';
      state.config = null;
      state.today = null;
      state.step = 'choose-profile';
      state.profileId = null;
    } finally {
      state.busy = false;
      await refresh();
      requestAnimationFrame(() => {
        refreshWaterVictoryPresentation(document.body, overlay, state.today, state.profileId);
      });
    }
  };

  const openFromSnapshot = () => {
    const { profiles } = state.snapshot;
    const profileId = resolveInitialProfileId(profiles);
    if (profileId == null) return false;
    const entry = waterEntryForToday(state.snapshot.entries[Number(profileId)]);
    if (!entry) return false;
    state.profiles = profiles.map((profile) => ({ ...profile }));
    state.profileId = profileId;
    state.config = { ...entry.config };
    state.today = { ...entry.today };
    state.loadingProfiles = false;
    return true;
  };

  const bootstrap = async () => {
    const guessedProfileId = isLocalWaterStorageMode() ? null : readLastProfileId();
    try {
      const profilesRequest = loadHealthProfiles();
      const earlyWater = guessedProfileId != null
        ? requestWater('GET', { profile_id: guessedProfileId }).catch(() => null)
        : null;
      state.profiles = await profilesRequest;
      state.loadingProfiles = false;
      const initialProfileId = resolveInitialProfileId(state.profiles);
      if (initialProfileId != null) {
        const early = earlyWater && Number(initialProfileId) === guessedProfileId ? await earlyWater : null;
        if (early) {
          state.profileId = initialProfileId;
          state.error = null;
          applyWaterState(state, early);
          writeLastProfileId(initialProfileId);
          persistSnapshot(state);
          await refresh();
          return;
        }
        await openProfileTracker(initialProfileId, { useCache: false });
        return;
      }
      state.step = 'choose-profile';
    } catch (error) {
      state.loadingProfiles = false;
      state.error = error instanceof Error ? error.message : 'Não foi possível carregar os perfis de saúde.';
    }
    await refresh();
  };

  const confirmProfileSelection = async (fromPickControl) => {
    const raw = fromPickControl?.value ?? overlay.querySelector('[data-home-water-pick]')?.value;
    const profileId = Number(raw);
    if (!Number.isFinite(profileId) || profileId <= 0) {
      state.error = 'Selecione um perfil para continuar.';
      await refresh();
      return;
    }
    await openProfileTracker(profileId);
  };

  overlay.addEventListener('click', async (event) => {
    if (!event.target.closest('.home-water-quick-modal')) {
      close();
      return;
    }
    const actionEl = event.target.closest('[data-action]');
    const action = actionEl?.dataset?.action;
    if (action === 'close') {
      close();
      return;
    }
    if (action === 'open-saude') {
      const intent = state.profileId != null && state.step === 'active'
        ? { profileId: state.profileId, screen: 'hub' }
        : null;
      close();
      options.launchSaude?.(intent);
      return;
    }
    if (action === 'confirm-profile') {
      await confirmProfileSelection(overlay.querySelector('[data-home-water-pick]'));
      return;
    }
    const doseBtn = event.target.closest('[data-water-amount]');
    if (doseBtn && !state.busy && !state.waterPatchInFlight && state.today) {
      const amount = Number(doseBtn.dataset.waterAmount);
      if (!validWaterAmount(amount)) return;
      const profileId = state.profileId;
      if (state.pendingCheckin?.profileId !== profileId) state.pendingCheckin = null;
      if (state.pendingCheckin && state.pendingCheckin.amount !== amount) {
        showAppConfirmation(`Repita ${state.pendingCheckin.amount} ml para confirmar a tentativa anterior.`);
        return;
      }
      state.pendingCheckin ||= { amount, profileId, requestId: crypto.randomUUID() };
      const { requestId } = state.pendingCheckin;
      const previousToday = state.today;
      const before = waterIntakePercent(previousToday);
      const optimisticToday = { ...previousToday, realizado_ml: previousToday.realizado_ml + amount };
      state.mutations += 1;
      const hadError = Boolean(state.error);
      state.waterPatchInFlight = true;
      state.error = null;
      state.today = optimisticToday;
      syncHomeWaterQuickDom(overlay, state, { animateFillFrom: before });
      try {
        const data = await requestWater('PATCH', { profile_id: profileId, quantidade_ml: amount, request_id: requestId });
        applyWaterState(state, data);
        state.pendingCheckin = null;
        persistSnapshot(state);
        showAppConfirmation(`Check-in confirmado: ${amount} ml registrados.`);
        if (overlay.isConnected) {
          const diverged = state.today.realizado_ml !== optimisticToday.realizado_ml;
          await syncHomeWaterQuickDom(overlay, state, diverged
            ? { animateFillFrom: waterIntakePercent(optimisticToday) }
            : { skipWaterDrop: true });
        }
      } catch (error) {
        state.today = previousToday;
        const reason = error instanceof Error ? error.message : 'Não foi possível registrar o consumo.';
        if (overlay.isConnected) {
          state.error = reason;
          showAppConfirmation(`${reason} Repita a opção de ${amount} ml para tentar novamente.`);
          syncHomeWaterQuickDom(overlay, state, { animateFillFrom: waterIntakePercent(optimisticToday) });
          hydrate({ withProfiles: false }).catch(() => {});
        } else {
          showAppConfirmation(`${reason} O registro de ${amount} ml não foi salvo.`);
        }
      } finally {
        state.waterPatchInFlight = false;
        if (overlay.isConnected) {
          if (state.error || hadError) await refresh();
          else syncHomeWaterQuickDom(overlay, state, { skipWaterDrop: true });
        }
      }
      return;
    }
  });

  overlay.addEventListener('change', async (event) => {
    const pickSelect = event.target.closest('[data-home-water-pick]');
    if (pickSelect) {
      state.error = null;
      return;
    }
    const profileSelect = event.target.closest('[data-home-water-profile]');
    if (!profileSelect?.value || state.step !== 'active' || state.busy || state.waterPatchInFlight) return;
    await openProfileTracker(Number(profileSelect.value));
  });

  overlay.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });

  if (openFromSnapshot()) {
    paintModal(overlay, state, options);
    await hydrate();
    return;
  }
  paintModal(overlay, state, options);
  await bootstrap();
}
