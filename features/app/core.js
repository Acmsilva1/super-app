/** Núcleo do SUPERAPP: estado de UI, versão, escuta de eventos e carga de dados. Os demais métodos entram por mixins (superApp.js). */
import { SuperAppAuth } from './auth.js';
import { createFinanceiroStore } from '../financeiro/store.js';
import { createListaComprasStore } from '../lista_compras/store.js';

export class SuperApp {
  constructor() {
      this.apps = [];
      this.roadmap = [];
      this.statistics = { totalApps: 0, activeApps: 0, betaApps: 0, openApps: 0 };
      this.openWindows = new Map();
      this.stores = { financeiro: createFinanceiroStore(), listaCompras: createListaComprasStore() };
      this.UI_STATE_KEY = 'superapp_ui_session_v1';
      this._hadUiSession = this.hasPersistedUiSession();
      this.uiState = this.loadUiState();
      this._uiStateRestored = false;
      this._sessionRestoreQueued = false;
      this.vizLibrariesReady = false;
      this.vizLibrariesLoading = null;
      this.notificationItems = [];
      this.notificationTimer = null;
      this.notificationDismissed = { targetDate: '', keys: [] };
      this.NOTIFICATION_DISMISS_KEY = 'superapp_notifications_dismissed_v1';
      this.FINANCEIRO_OPERATIONS_KEY = 'superapp_financeiro_operations_v1';
      this.FINANCEIRO_OPERATION_TIMEOUT_MS = 2 * 60 * 1000;
      this.financeiroOperationAlerts = [];
      this.financeiroOperationTimers = new Map();
      this.financeiroSaldoStorePromise = null;
      this.appDisplayVersion = 'V.1.0.0';
      this.init();
  }

  uiStateStorage() {
      try {
          return sessionStorage;
      } catch (_err) {
          return null;
      }
  }

  hasPersistedUiSession() {
      const storage = this.uiStateStorage();
      if (!storage) return false;
      return Boolean(storage.getItem(this.UI_STATE_KEY));
  }

  emptyUiState() {
      return { openApps: [], windowScrolls: {}, appTabs: {}, lastActiveAppId: null, checkpoint: null, appMeta: {} };
  }

  async init() {
      try {
          if ('scrollRestoration' in history) {
              history.scrollRestoration = 'manual';
          }
          const canOpenApp = await SuperAppAuth.init();
          if (!canOpenApp) return;
          this.setupEventListeners();
          await this.loadData();
          this.updateStatistics();
          this.backgroundDataPromise = this.loadBackgroundData();
          this.startNotificationCenter();
          this.restoreFinanceiroOperations();
          this.loadAppVersionManifest().finally(() => this.ensureHomeVersionBadge());
      } finally {
          this.dismissLaunchSplash();
      }
  }

  dismissLaunchSplash() {
      const splash = document.getElementById('appLaunchSplash');
      if (!splash || splash.dataset.dismissed === 'true') return;
      splash.dataset.dismissed = 'true';
      const status = splash.querySelector('.app-launch-splash__status');
      if (status) status.textContent = 'Tudo pronto';
      splash.classList.add('is-complete', 'is-ready');
      window.setTimeout(() => splash.remove(), 360);
  }

  playInteractionFeedback(element, className) {
      if (!element || (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
      element.classList.remove(className);
      void element.offsetWidth;
      element.classList.add(className);
      const clear = () => element.classList.remove(className);
      element.addEventListener('animationend', clear, { once: true });
      window.setTimeout(clear, 700);
  }

  async loadAppVersionManifest() {
      try {
          const response = await fetch('/app-version.json', { cache: 'no-store' });
          if (!response.ok) return;
          const data = await response.json();
          if (typeof data?.display === 'string' && data.display.trim()) {
              this.appDisplayVersion = data.display.trim();
          }
          if (typeof data?.cacheVersion === 'string') window.__superappRelease = data.cacheVersion;
      } catch (_err) {
          /* mantém fallback */
      }
      this.refreshVersionBadges();
  }

  refreshVersionBadges() {
      document.querySelectorAll('.app-version-badge').forEach((badge) => {
          badge.textContent = this.getAppDisplayVersion();
      });
  }

  loadUiState() {
      try {
          localStorage.removeItem('superapp_ui_state_v1');
      } catch (_err) {}
      const storage = this.uiStateStorage();
      if (!storage) return this.emptyUiState();
      try {
          const raw = storage.getItem(this.UI_STATE_KEY);
          if (!raw) return this.emptyUiState();
          const parsed = JSON.parse(raw);
          return {
              openApps: Array.isArray(parsed?.openApps) ? parsed.openApps : [],
              windowScrolls: parsed?.windowScrolls && typeof parsed.windowScrolls === 'object' ? parsed.windowScrolls : {},
              appTabs: parsed?.appTabs && typeof parsed.appTabs === 'object' ? parsed.appTabs : {},
              lastActiveAppId: typeof parsed?.lastActiveAppId === 'string' ? parsed.lastActiveAppId : null,
              checkpoint: parsed?.checkpoint && typeof parsed.checkpoint === 'object' ? parsed.checkpoint : null,
              appMeta: parsed?.appMeta && typeof parsed.appMeta === 'object' ? parsed.appMeta : {},
          };
      } catch (_err) {
          return this.emptyUiState();
      }
  }

  saveUiState() {
      const storage = this.uiStateStorage();
      if (!storage) return;
      try {
          storage.setItem(this.UI_STATE_KEY, JSON.stringify(this.uiState));
      } catch (_err) {}
  }

  rememberWindowScroll(appId, scrollTop) {
      if (!appId) return;
      if (!this.uiState.windowScrolls || typeof this.uiState.windowScrolls !== 'object') this.uiState.windowScrolls = {};
      this.uiState.windowScrolls[appId] = Math.max(0, Number(scrollTop) || 0);
      this.saveUiState();
  }

  resetModuleWindowScroll(appId, contentEl) {
      if (this.uiState.windowScrolls && appId in this.uiState.windowScrolls) {
          delete this.uiState.windowScrolls[appId];
          this.saveUiState();
      }
      this.rememberWindowScroll(appId, 0);
      if (contentEl) {
          requestAnimationFrame(() => {
              contentEl.scrollTop = 0;
          });
      }
  }

  getAppDisplayVersion() {
      return this.appDisplayVersion || 'V.1.0.0';
  }

  ensureHomeVersionBadge() {
      const host = document.getElementById('apps');
      if (!host) return;
      let badge = host.querySelector('.app-version-badge--home');
      if (!badge) {
          badge = document.createElement('span');
          badge.className = 'app-version-badge app-version-badge--home';
          badge.setAttribute('aria-hidden', 'true');
          host.appendChild(badge);
      }
      badge.textContent = this.getAppDisplayVersion();
  }

  ensureAppVersionBadge(windowElement) {
      if (!windowElement) return;
      let badge = windowElement.querySelector('.app-version-badge:not(.app-version-badge--home)');
      if (!badge) {
          badge = document.createElement('span');
          badge.className = 'app-version-badge';
          badge.setAttribute('aria-hidden', 'true');
          windowElement.appendChild(badge);
      }
      badge.textContent = this.getAppDisplayVersion();
  }

  rememberAppCheckpoint(appId, patch = {}) {
      if (!appId) return;
      if (!this.uiState.appMeta || typeof this.uiState.appMeta !== 'object') this.uiState.appMeta = {};
      this.uiState.appMeta[appId] = {
          ...(this.uiState.appMeta[appId] || {}),
          ...patch,
      };
      if (this.uiState.checkpoint && typeof this.uiState.checkpoint === 'object') {
          if (!this.uiState.checkpoint.appMeta || typeof this.uiState.checkpoint.appMeta !== 'object') {
              this.uiState.checkpoint.appMeta = {};
          }
          this.uiState.checkpoint.appMeta[appId] = {
              ...(this.uiState.checkpoint.appMeta[appId] || {}),
              ...patch,
          };
      }
      this.saveUiState();
  }

  restoreWindowScroll(appId, contentEl) {
      if (!appId || !contentEl) return;
      const y = Number(this.uiState.windowScrolls?.[appId] || 0);
      if (!Number.isFinite(y)) return;
      requestAnimationFrame(() => {
          contentEl.scrollTop = y;
      });
  }

  persistOpenAppsState(activeAppId = null) {
      this.uiState.openApps = Array.from(this.openWindows.keys());
      if (activeAppId) this.uiState.lastActiveAppId = activeAppId;
      if (this.openWindows.size > 0) {
          this.uiState.checkpoint = {
              openApps: [...this.uiState.openApps],
              windowScrolls: { ...(this.uiState.windowScrolls || {}) },
              appTabs: { ...(this.uiState.appTabs || {}) },
              lastActiveAppId: this.uiState.lastActiveAppId || null,
              appMeta: { ...(this.uiState.appMeta || {}) },
          };
      } else {
          this.uiState.checkpoint = null;
          this.uiState.lastActiveAppId = null;
      }
      this.saveUiState();
  }

  restoreUiStateAfterAppsLoaded() {
      if (this._uiStateRestored) return;
      this._uiStateRestored = true;
      const checkpoint = this.uiState.checkpoint || {};
      const openApps = Array.isArray(checkpoint.openApps) && checkpoint.openApps.length
          ? checkpoint.openApps
          : (Array.isArray(this.uiState.openApps) ? this.uiState.openApps : []);
      if (!openApps.length || this._sessionRestoreQueued) return;
      this._sessionRestoreQueued = true;
      requestAnimationFrame(() => {
          openApps.forEach((appId) => {
              if (appId && !this.openWindows.has(appId)) {
                  this.launchApp(appId);
              }
          });
          this._sessionRestoreQueued = false;
      });
  }

  loadExternalScript(src) {
      return new Promise((resolve, reject) => {
          const existing = document.querySelector(`script[data-src="${src}"]`);
          if (existing) {
              if (existing.dataset.loaded === 'true') return resolve(true);
              existing.addEventListener('load', () => resolve(true), { once: true });
              existing.addEventListener('error', () => reject(new Error(`Falha ao carregar script: ${src}`)), { once: true });
              return;
          }
          const script = document.createElement('script');
          script.src = src;
          script.async = false;
          script.dataset.src = src;
          script.onload = () => {
              script.dataset.loaded = 'true';
              resolve(true);
          };
          script.onerror = () => reject(new Error(`Falha ao carregar script: ${src}`));
          document.head.appendChild(script);
      });
  }

  setupEventListeners() {
      const navApps = document.getElementById('navApps');
      if (navApps) {
          navApps.addEventListener('click', (e) => {
              e.preventDefault();
              this.returnHome();
          });
      }
      document.querySelector('.menu-toggle').addEventListener('click', () => {
          const nav = document.querySelector('nav');
          nav.classList.toggle('nav-open');
      });
      document.querySelectorAll('nav a').forEach(link => {
          link.addEventListener('click', () => {
              if (window.innerWidth <= 768) document.querySelector('nav').classList.remove('nav-open');
          });
      });
      document.getElementById('notificationsBtn')?.addEventListener('click', () => {
          this.openNotificationsModal();
      });
      this.bindHomeFinanceStoryMobileTrigger?.();
      document.getElementById('homeFinanceSummary')?.addEventListener('click', (e) => {
          if (e.target.closest('[data-home-fin-retry]')) {
              this.refreshHomeFinanceSummary({ force: true });
              return;
          }
          if (e.target.closest('.home-fin-banner[data-home-fin-open]')) this.launchApp('financeiro');
      });
      document.getElementById('homeFinanceSummary')?.addEventListener('keydown', (e) => {
          if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.home-fin-banner[data-home-fin-open]')) {
              e.preventDefault();
              this.launchApp('financeiro');
          }
      });
      document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && document.body.classList.contains('view-apps')) this.refreshHomeFinanceSummary();
      });
      document.getElementById('homeFinanceFab')?.addEventListener('click', (e) => {
          this.quickAddFinanceiro(e);
      });
      document.getElementById('homeWaterFab')?.addEventListener('click', (e) => {
          this.quickAddWater(e);
      });
      document.getElementById('homeDietFab')?.addEventListener('click', (e) => {
          this.quickOpenDiet(e);
      });
      document.getElementById('homeTrainingFab')?.addEventListener('click', (e) => {
          this.quickOpenTraining(e);
      });
      document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') this.persistOpenAppsState(this.uiState.lastActiveAppId || null);
      });
      window.addEventListener('pageshow', (event) => {
          if (event.persisted) this.persistOpenAppsState(this.uiState.lastActiveAppId || null);
      });
      window.addEventListener('beforeunload', () => {
          this.persistOpenAppsState();
      });
  }

  // ============================================
  // CARREGAR DADOS DO BACKEND
  // ============================================
  async loadData() {
      await this.loadApps();
  }

  async loadBackgroundData() {
      const results = await Promise.allSettled([
          Promise.resolve().then(() => this.loadStatistics()).then(() => this.updateStatistics()),
          Promise.resolve().then(() => this.loadRoadmap()),
          Promise.resolve().then(() => this.setupAdminUsers()),
      ]);
      for (const result of results) {
          if (result.status === 'rejected') console.warn('Falha na carga secundária:', result.reason);
      }
  }

  updateStatistics() {
      this.statistics.openApps = this.openWindows.size;
      const showHomeQuickActions = this.openWindows.size === 0;
      const quickbar = document.getElementById('homeQuickbar');
      if (quickbar) quickbar.style.display = showHomeQuickActions ? '' : 'none';
  }

  // ============================================
  // MÉTODOS PARA INTEGRAÇÃO COM BACKEND
  // ============================================

  /**
   * Método para você chamar quando receber dados do backend
   * Exemplo: superApp.setApps(dataFromBackend)
   */
  setApps(apps) {
      this.apps = Array.isArray(apps)
          ? apps.filter((app) => !this.isRemovedLegacyApp(app?.id))
          : [];
      this.renderApps();
  }

  /**
   * Método para você chamar quando receber estatísticas do backend
   * Exemplo: superApp.setStatistics(statsFromBackend)
   */
  setStatistics(stats) {
      this.statistics = { ...stats, openApps: this.openWindows.size };
  }

  /**
   * Método para você chamar quando receber roadmap do backend
   * Exemplo: superApp.setRoadmap(roadmapFromBackend)
   */
  setRoadmap(roadmap) {
      this.roadmap = roadmap;
      this.renderRoadmap();
  }
}
