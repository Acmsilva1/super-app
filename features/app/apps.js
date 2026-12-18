import { escapeHtml } from './shared.js';
import { mesAnoExtenso, resumoMensalFromData, resumoMensalItens } from '../financeiro/resumoMensal.js';

/** Métodos do SuperApp: apps. Aplicados ao protótipo em superApp.js. */
export const appsMethods = {
  async loadApps() {
      try {
          const response = await fetch('/api/apps');
          if (!response.ok) throw new Error('Falha ao carregar aplica??es');
          const data = await response.json();
          this.apps = Array.isArray(data) ? data : (data.apps || []);
          this.renderApps();
          if (this._hadUiSession) {
              this.restoreUiStateAfterAppsLoaded();
          } else {
              this.returnHome();
          }
      } catch (error) {
          console.error('Erro ao carregar aplica??es:', error);
          this.apps = [];
          this.renderApps();
          if (!this._hadUiSession) this.returnHome();
      }
  },

  async loadStatistics() {
      try {
          const response = await fetch('/api/statistics');
          if (!response.ok) throw new Error('Falha ao carregar estat?sticas');
          const data = await response.json();
          this.statistics = { ...data, openApps: this.openWindows.size };
      } catch (error) {
          console.error('Erro ao carregar estat?sticas:', error);
          this.statistics = { totalApps: 0, activeApps: 0, betaApps: 0, openApps: this.openWindows.size };
      }
  },

  async loadRoadmap() {
      try {
          const response = await fetch('/api/roadmap');
          if (!response.ok) throw new Error('Falha ao carregar roadmap');
          const data = await response.json();
          this.roadmap = Array.isArray(data) ? data : (data.roadmap || []);
          this.renderRoadmap();
      } catch (error) {
          console.error('Erro ao carregar roadmap:', error);
          this.roadmap = [];
          this.renderRoadmap();
      }
  },

  renderApps() {
      const container = document.getElementById('appsContainer');
      const homeOrder = ['financeiro', 'saude', 'lista_compras', 'fluxograma'];
      const orderOf = (app) => {
          const idx = homeOrder.indexOf(String(app?.id || ''));
          return idx === -1 ? homeOrder.length : idx;
      };
      const apps = this.apps
          .filter((app) => !this.isRemovedLegacyApp(app?.id))
          .sort((a, b) => orderOf(a) - orderOf(b));

      if (apps.length === 0) {
          container.innerHTML = '<li class="fin-empty">Nenhuma aplicação disponível.</li>';
          return;
      }

      container.innerHTML = apps.map((app) => `
                    <li>
                        <button type="button" class="home-app-row" data-app-id="${escapeHtml(app.id)}">
                            <span class="home-app-row__icon"><img src="${escapeHtml(this.getAppCardIconSrc(app))}" alt="" aria-hidden="true" loading="lazy"></span>
                            <span class="home-app-row__name">${escapeHtml(app.title || 'Aplicação')}</span>
                            <i class="fas fa-chevron-right home-app-row__chevron" aria-hidden="true"></i>
                        </button>
                    </li>
                `).join('');
      container.querySelectorAll('[data-app-id]').forEach((btn) => {
          btn.onclick = () => this.launchApp(btn.dataset.appId);
      });
      this.refreshAppApiStatuses();
      this.refreshHomeFinanceSummary({ force: true });
  },

  /** O card do resumo financeiro só existe para quem recebe o app "financeiro" em /api/apps (e o /api/financeiro exige a mesma permissão). */
  canSeeHomeFinanceSummary() {
      return Array.isArray(this.apps) && this.apps.some((app) => app?.id === 'financeiro');
  },

  /** Card da tela inicial com o resumo do mês atual (America/Sao_Paulo), mesma fonte e mesma conta do hub do Financeiro. */
  async refreshHomeFinanceSummary({ force = false } = {}) {
      const host = document.getElementById('homeFinanceSummary');
      if (!host) return;
      this.bindHomeFinanceStoryMobileTrigger();
      if (!this.canSeeHomeFinanceSummary()) {
          host.hidden = true;
          host.replaceChildren();
          host.classList.remove('has-story');
          this._homeFinanceSummaryMes = '';
          return;
      }
      const mesAno = this.getMesAnoAtual();
      if (this._homeFinanceSummaryLoading) return;
      const fresh = Date.now() - (this._homeFinanceSummaryAt || 0) < 30000;
      if (!force && fresh && this._homeFinanceSummaryMes === mesAno) {
          this.syncHomeFinanceStory(mesAno);
          return;
      }
      this._homeFinanceSummaryLoading = true;
      const title = `Resumo financeiro · ${mesAnoExtenso(mesAno)} (mês atual)`;
      const label = `<h3 class="home-fin-banner__label" id="homeFinanceSummaryTitle">${escapeHtml(title)}</h3>`;
      const paint = (bannerHtml) => {
          host.hidden = false;
          // Preserva o painel de storytelling do desktop (e as instâncias ECharts) quando o banner é repintado.
          const story = host.querySelector(':scope > .home-fin-story');
          host.innerHTML = bannerHtml;
          if (story) host.appendChild(story);
      };
      if (this._homeFinanceSummaryMes !== mesAno || !host.querySelector('.home-fin-banner[data-home-fin-open]')) {
          paint(`<div class="home-fin-banner is-loading" aria-busy="true">${label}<p class="home-fin-banner__status" role="status">Carregando resumo…</p></div>`);
      }
      try {
          if (!this._homeFinanceMaterialized) this._homeFinanceMaterialized = new Set();
          if (!this._homeFinanceMaterialized.has(mesAno)) {
              this._homeFinanceMaterialized.add(mesAno);
              try {
                  await fetch('/api/financeiro', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ acao: 'materializar_despesas_fixas', mes_ano: mesAno }),
                  });
              } catch (_) { /* igual ao Financeiro: melhor esforço */ }
          }
          const [dataRes, poupancaRes] = await Promise.all(['data', 'poupanca'].map(async (secao) => {
              const res = await fetch(`/api/financeiro?mes_ano=${encodeURIComponent(mesAno)}&secao=${secao}${secao === 'poupanca' ? '&limit=1' : ''}`, { cache: 'no-store' });
              return this.readApiJsonOrThrow(res, 'Falha ao carregar o resumo');
          }));
          if (!this.canSeeHomeFinanceSummary()) return;
          const resumo = resumoMensalFromData({ dashboard: dataRes.dashboard, poupanca: poupancaRes.poupanca });
          const money = (value) => this.formatMoneyBr(Number(value || 0));
          const vazio = !resumo.receitas && !resumo.fixas && !resumo.variadas;
          const itens = resumoMensalItens(resumo);
          const tone = (item) => (item.tone ? ` is-${item.tone}` : '');
          paint(`<div class="home-fin-banner" data-home-fin-open tabindex="0" title="Abrir Financeiro" aria-labelledby="homeFinanceSummaryTitle">${label}
                ${vazio ? '<p class="home-fin-banner__status" role="status">Sem lançamentos neste mês ainda.</p>' : ''}
                <ul class="home-fin-banner__grid">${itens.map((item) => `<li class="home-fin-banner__item"><span class="home-fin-banner__item-label">${escapeHtml(item.label)}</span><span class="home-fin-banner__item-value${tone(item)}">${escapeHtml(money(item.value))}</span></li>`).join('')}</ul>
            </div><button type="button" class="home-fin-story-trigger" data-home-story-open aria-label="Abrir História do mês" aria-haspopup="dialog"><i class="fas fa-chart-line" aria-hidden="true"></i><span>História</span></button>`);
          this._homeFinanceSummaryAt = Date.now();
          this._homeFinanceSummaryMes = mesAno;
          this.syncHomeFinanceStory(mesAno, { force });
      } catch (error) {
          console.error('Erro ao carregar o resumo financeiro da tela inicial:', error);
          this._homeFinanceMaterialized?.delete(mesAno);
          paint(`<div class="home-fin-banner is-error">${label}<p class="home-fin-banner__status" role="alert">Não foi possível carregar o resumo financeiro.</p><button type="button" class="home-fin-banner__retry" data-home-fin-retry>Tentar de novo</button></div>`);
          this._homeFinanceSummaryMes = '';
      } finally {
          this._homeFinanceSummaryLoading = false;
      }
  },

  /**
   * Mobile (< 1024px): toque no ícone "História" do card abre a folha em tela cheia.
   * O módulo (e o ECharts) só é baixado nesse toque. Listener delegado no document, então
   * repinturas do resumo da home nunca perdem o gatilho.
   */
  bindHomeFinanceStoryMobileTrigger() {
      if (this._homeFinanceStoryMobileBound) return;
      this._homeFinanceStoryMobileBound = true;
      document.addEventListener('click', (e) => {
          const btn = e.target.closest?.('[data-home-story-open]');
          if (!btn) return;
          e.preventDefault();
          e.stopPropagation();
          this.openHomeFinanceStoryMobile(btn);
      });
  },

  openHomeFinanceStoryMobile(trigger) {
      if (!this.canSeeHomeFinanceSummary()) return;
      if (typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1024px)').matches) return;
      const mesAno = this.getMesAnoAtual();
      import('../financeiro/homeStoryMobile.js')
          .then((m) => m.openHomeStoryMobile({ mesAno, trigger }))
          .catch((error) => console.warn('História do mês indisponível:', error));
  },

  /**
   * Storytelling financeiro em ECharts só na home desktop (>= 1024px). O módulo (e o ECharts) só é baixado nesse caso;
   * no mobile o banner continua exatamente como antes.
   */
  syncHomeFinanceStory(mesAno, { force = false } = {}) {
      const host = document.getElementById('homeFinanceSummary');
      if (!host || typeof window.matchMedia !== 'function') return;
      if (!this._homeFinanceStoryMedia) {
          this._homeFinanceStoryMedia = window.matchMedia('(min-width: 1024px)');
          this._homeFinanceStoryMedia.addEventListener?.('change', () => {
              if (document.body.classList.contains('view-apps')) this.refreshHomeFinanceSummary({ force: true });
          });
      }
      const desktop = this._homeFinanceStoryMedia.matches;
      if (!desktop || !this.canSeeHomeFinanceSummary()) {
          if (host.querySelector('.home-fin-story')) {
              import('../financeiro/homeStoryDesktop.js').then((m) => m.unmountHomeFinanceStory(host)).catch(() => {});
          }
          return;
      }
      import('../financeiro/homeStoryDesktop.js')
          .then((m) => m.mountHomeFinanceStory(host, { mesAno, force }))
          .catch((error) => console.warn('Painel de storytelling indisponível:', error));
  },

  isRemovedLegacyApp(appId) {
      const id = String(appId || '').toLowerCase();
      return id === 'vendas';
  },

  getAppHealthUrl(app) {
      const explicit = String(app?.health_path || '').trim();
      if (explicit) return explicit;
      const map = {
          financeiro: '/api/financeiro?health=1',
          lista_compras: '/api/lista-compras?health=1',
          fluxograma: '/api/fluxograma?health=1',
          saude: '/api/saude?health=1',
      };
      return map[String(app?.id || '')] || '';
  },

  async refreshAppApiStatuses() {
      const checks = this.apps.filter((app) => !this.isRemovedLegacyApp(app?.id)).map(async (app) => {
          const appId = String(app.id || '');
          const badge = Array.from(document.querySelectorAll('[data-app-status-id]'))
              .find((node) => node.dataset.appStatusId === appId);
          if (!badge) return;
          const url = this.getAppHealthUrl(app);
          if (!url) {
              badge.dataset.apiStatus = 'error';
              badge.textContent = 'API sem rota';
              badge.title = 'Nenhuma rota de API configurada para este app';
              return;
          }
          badge.dataset.apiStatus = 'checking';
          badge.textContent = 'Verificando API';
          try {
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 8000);
              const res = await fetch(url, { method: 'GET', signal: controller.signal, cache: 'no-store' });
              clearTimeout(timer);
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              badge.dataset.apiStatus = 'ok';
              badge.textContent = 'API conectada';
              badge.title = `Conectado: ${url}`;
          } catch (err) {
              badge.dataset.apiStatus = 'error';
              badge.textContent = 'API com falha';
              badge.title = `${url} - ${err?.message || 'falha ao conectar'}`;
          }
      });
      await Promise.allSettled(checks);
  },

  async quickAddFinanceiro(event) {
      if (event) {
          event.preventDefault();
          event.stopPropagation();
      }
      if (!this._quickFinanceiroContextEl) {
          this._quickFinanceiroContextEl = document.createElement('div');
      }
      this._quickFinanceiroContextEl.setAttribute('data-mes-ano', this.getMesAnoAtual());
      this.openFinanceiroModal(this._quickFinanceiroContextEl, { defaultTipo: 'gasto_variado' });
  },

  async quickAddWater(event) {
      if (event) {
          event.preventDefault();
          event.stopPropagation();
      }
      try {
          const mod = await import('../saude/homeWaterQuick.js?v=2026-10-13-water-quick-v3');
          await mod.openHomeWaterQuickModal({
              launchSaude: (intent) => this.openSaudeAt(intent),
          });
      } catch (err) {
          console.error(err);
          await this.showAlert('Água', 'Não foi possível abrir o registro rápido de água.');
      }
  },

  async quickOpenDiet(event) {
      if (event) {
          event.preventDefault();
          event.stopPropagation();
      }
      try {
          const mod = await import('../saude/homeDietQuick.js?v=2026-10-16-diet-profile-picker-v1');
          await mod.openHomeDietQuickModal({
              launchSaude: (intent) => this.openSaudeAt(intent),
          });
      } catch (err) {
          console.error(err);
          await this.showAlert('Dietas', 'Não foi possível abrir o atalho de dietas.');
      }
  },

  async quickOpenTraining(event) {
      event?.preventDefault();
      event?.stopPropagation();
      try {
          const mod = await import('../treino/homeTrainingQuick.js?v=2026-12-02-home-css-v1');
          await mod.openHomeTrainingQuick({ launchSaude: (intent) => this.openSaudeAt(intent) });
      } catch (err) {
          console.error(err);
          await this.showAlert('Treino', 'Não foi possível abrir o atalho de treino.');
      }
  },

  openSaudeAt(intent = null) {
      this._saudeOpenIntent = intent;
      const profileId = Number(intent?.profileId);
      if (Number.isFinite(profileId) && profileId > 0) {
          this.rememberAppCheckpoint('saude', {
              view: 'profile-detail',
              selectedProfileId: profileId,
              profileScreen: intent.screen || 'hub',
          });
      }
      if (this.openWindows.has('saude')) this.closeWindow('window-saude');
      this.launchApp('saude');
  },

  getAppTone(app, idx = 0) {
      const id = String(app?.id || '').toLowerCase();
      if (id.includes('fin') || id.includes('despesa')) return 'warm';
      if (id.includes('saude')) return 'growth';
      if (id.includes('flux')) return 'energy';
      return ['cool', 'growth', 'warm', 'energy'][idx % 4];
  },

  getAppCardIconSrc(app) {
      const id = String(app?.id || '').toLowerCase();
      if (id.includes('fin') || id.includes('despesa')) return '/icone%20financeiro.png';
      if (id.includes('flux')) return '/icone%20fluxograma.png';
      if (id.includes('lista') || id.includes('compra')) return '/icone%20lista%20de%20compras.png';
      if (id.includes('saude')) return '/icone%20saude.png';
      return '/icon-192.png';
  },

  getMotionHelpers() {
      const root = window.motion || window.Motion || null;
      if (!root || typeof root.animate !== 'function') return null;
      return {
          animate: root.animate.bind(root),
          stagger: typeof root.stagger === 'function' ? root.stagger.bind(root) : null
      };
  },

  getAppCategoryLabel(app) {
      const category = String(app?.category || '').trim();
      if (!category) return 'Geral';
      return category;
  },

  getAppStatusLabel(app) {
      const status = String(app?.status || '').toLowerCase();
      if (status === 'beta') return 'Beta';
      if (status === 'open') return 'Aberto';
      if (status === 'maintenance') return 'Manutencao';
      return 'Verificando API';
  },

  getAppPreviewDescription(app) {
      const text = String(app?.description || '').replace(/\s+/g, ' ').trim();
      if (!text) return 'Modulo pronto para uso no ecossistema do SUPERAPP.';
      if (text.length <= 104) return text;
      return `${text.slice(0, 101).trim()}...`;
  },

  animateAppCards() {
      const helpers = this.getMotionHelpers();
      const cards = document.querySelectorAll('#appsContainer .app-card');
      if (!cards.length) return;
      if (!helpers) return;
      const delayPattern = helpers.stagger ? helpers.stagger(0.04) : 0;
      helpers.animate(
          cards,
          { opacity: [0, 1], y: [18, 0], scale: [0.97, 1], filter: ['blur(2px)', 'blur(0px)'] },
          { duration: 0.55, delay: delayPattern, easing: 'cubic-bezier(.2,.8,.2,1)' }
      );
      cards.forEach((card) => {
          const icon = card.querySelector('.app-icon-box');
          const details = card.querySelectorAll('.app-card-title, .app-open-hint');
          if (icon) {
              helpers.animate(
                  icon,
                  { opacity: [0, 1], scale: [0.82, 1] },
                  { duration: 0.4, delay: 0.05, easing: 'ease-out' }
              );
          }
          if (details.length) {
              const detailsDelay = helpers.stagger ? helpers.stagger(0.03, { startDelay: 0.08 }) : 0.12;
              helpers.animate(
                  details,
                  { opacity: [0, 1], y: [8, 0] },
                  { duration: 0.36, delay: detailsDelay, easing: 'ease-out' }
              );
          }
      });
  },

  renderRoadmap() {
      const container = document.getElementById('roadmapContainer');
      if (!container) return;

      if (this.roadmap.length === 0) {
          container.innerHTML = `
                        <div class="roadmap-empty">
                            <div>
                                <div class="roadmap-empty-icon">
                                    <i class="fas fa-map"></i>
                                </div>
                                <p class="roadmap-empty-text">Roadmap não carregado</p>
                                <p class="mt-2" style="font-size: 0.875rem; color: #bfdbfe;">O roadmap será carregado do backend</p>
                            </div>
                        </div>
                    `;
          return;
      }

      container.innerHTML = this.roadmap.map(item => `
                    <div class="timeline-item">
                        <div class="timeline-indicator">${item.step}</div>
                        <div class="timeline-content">
                            <h4>${item.title}</h4>
                            <p>${item.description}</p>
                        </div>
                    </div>
                `).join('');
  },
};
