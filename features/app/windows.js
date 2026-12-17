import { escapeHtml } from './shared.js';

/** Métodos do SuperApp: windows. Aplicados ao protótipo em superApp.js. */
export const windowMethods = {
  launchApp(appId) {
      if (this.isRemovedLegacyApp(appId)) {
          console.warn(`O modulo legado "${appId}" foi removido do shell atual.`);
          return;
      }
      if (this.openWindows.has(appId)) {
          return;
      }

      const app = this.apps.find(a => a.id === appId);
      if (!app) return;

      const windowId = `window-${appId}`;
      const windowElement = document.createElement('div');
      windowElement.id = windowId;
      windowElement.className = 'app-window maximized';
      windowElement.innerHTML = `
                    <div class="window-header maximized">
                        <div class="window-title-group">
                            <i class="fas ${app.icon}"></i>
                            <div class="window-title">${app.title}</div>
                        </div>
                        <div class="window-controls">
                            <button class="window-btn" data-ui-command="goHome" data-ui-window="${escapeHtml(windowId)}" title="Voltar para a tela inicial" aria-label="Voltar para a tela inicial">
                                <i class="fas fa-arrow-left" aria-hidden="true"></i>
                            </button>
                            <button class="window-btn" data-ui-command="closeWindow" data-ui-window="${escapeHtml(windowId)}" title="Fechar">
                                <i class="fas fa-times"></i>
                            </button>
                        </div>
                    </div>
                    <div class="window-content maximized">
                        <div class="window-placeholder">
                            <i class="fas ${app.icon}"></i>
                            <p style="font-weight: 600; margin-bottom: 0.5rem;">${app.title}</p>
                            <p style="font-size: 0.75rem; margin-top: 1rem; color: #d1d5db;">Carregando...</p>
                        </div>
                    </div>
                `;

      document.getElementById('windowsContainer').appendChild(windowElement);
      this.openWindows.set(appId, windowElement);
      this.ensureAppVersionBadge(windowElement);
      this.persistOpenAppsState(appId);
      this.updateStatistics();
      const contentEl = windowElement.querySelector('.window-content');
      contentEl.setAttribute('data-app-id', appId);
      contentEl.addEventListener('scroll', () => {
          this.rememberWindowScroll(appId, contentEl.scrollTop);
      }, { passive: true });
      this.loadAppContent(appId, contentEl);
  },

  async loadAppContent(appId, contentEl) {
      if (contentEl && typeof contentEl._cleanup === 'function') {
          contentEl._cleanup();
      }
      const prevRoot = contentEl.querySelector('#fluxograma-root');
      if (prevRoot && prevRoot._fluxOnResize) {
          window.removeEventListener('resize', prevRoot._fluxOnResize);
      }
      const previousScrollTop = contentEl.scrollTop || 0;
      contentEl.classList.remove('fluxograma-window-content');
      contentEl.innerHTML = '<div class="app-loading"><i class="fas fa-spinner spinner"></i> Carregando...</div>';
      if (appId === 'fluxograma') {
          contentEl.classList.add('fluxograma-window-content');
          await this.renderFluxogramaContent(contentEl);
          const savedScroll = Number(this.uiState.windowScrolls?.[appId]);
          const scrollToRestore = Number.isFinite(savedScroll) ? savedScroll : previousScrollTop;
          this.rememberWindowScroll(appId, scrollToRestore);
          this.restoreWindowScroll(appId, contentEl);
          return;
      }
      if (appId === 'saude') {
          try {
              const mod = await import('../saude/index.js?v=2026-12-10-list-scroll-v1');
              const intent = this._saudeOpenIntent;
              this._saudeOpenIntent = null;
              await mod.renderSaudeContent(contentEl, { intent });
              this.resetModuleWindowScroll(appId, contentEl);
          } catch (err) {
              console.error(err);
              contentEl.innerHTML = '<div class="app-error"><i class="fas fa-exclamation-triangle"></i> Não foi possível carregar o módulo Saúde.</div>';
          }
          return;
      }
      const apiMap = { financeiro: 'financeiro', lista_compras: 'lista-compras' };
      const path = apiMap[appId];
      if (!path) return;
      let mesAno = contentEl.getAttribute('data-mes-ano');
      if (appId === 'financeiro' && !mesAno) mesAno = this.getMesAnoAtual();
      if (appId === 'financeiro') {
          const financeCheckpoint = {
              ...(this.uiState.checkpoint?.appMeta?.financeiro || {}),
              ...(this.uiState.appMeta?.financeiro || {}),
          };
          if (!mesAno && financeCheckpoint.mesAno) mesAno = financeCheckpoint.mesAno;
          const screenFromDom = this.stores.financeiro.state.initialRenderDone
              ? contentEl.getAttribute('data-finance-screen')
              : 'hub';
          this.stores.financeiro.set({ initialRenderDone: true });
          contentEl.setAttribute('data-finance-screen', this.normalizeFinanceScreen(screenFromDom));
          if (contentEl.getAttribute('data-finance-screen') === 'simulador') {
              await this.renderFinanceSimulador(contentEl);
              return;
          }
      }
      let financeRequestVersion;
      try {
          if (appId === 'financeiro') {
              const resolvedMesAno = mesAno || this.getMesAnoAtual();
              const sections = this.financeSectionsForScreen(contentEl.getAttribute('data-finance-screen'));
              const requestedScreen = contentEl.getAttribute('data-finance-screen');
              const requestVersion = (this.stores.financeiro.state.loadVersion || 0) + 1;
              this.stores.financeiro.set({ loadVersion: requestVersion });
              financeRequestVersion = requestVersion;
              this.stores.financeiro.set({ screenLoading: false });
              if (!sections.length) {
                  this.renderFinanceiroContent(contentEl, { mes_ano: resolvedMesAno });
                  return;
              }
              this.stores.financeiro.set({ screenLoading: true });
              this.renderFinanceiroContent(contentEl, { mes_ano: resolvedMesAno });
              // Continua contas fixas do mês anterior (ex.: dez→jan) antes de carregar a tela.
              if (sections.includes('data')) {
                  try {
                      await fetch('/api/financeiro', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ acao: 'materializar_despesas_fixas', mes_ano: resolvedMesAno }),
                      });
                  } catch (_) { /* materialização best-effort; GET segue mesmo se falhar */ }
              }
              const responses = await Promise.all(sections.map(async (section) => {
                  const res = await fetch('/api/financeiro?mes_ano=' + encodeURIComponent(resolvedMesAno)
                      + '&secao=' + encodeURIComponent(section), { cache: 'no-store' });
                  return this.readApiJsonOrThrow(res, 'Falha ao carregar');
              }));
              const loadedMesAno = responses[0]?.mes_ano || resolvedMesAno;
              if (contentEl.isConnected === false || this.stores.financeiro.state.loadVersion !== requestVersion || contentEl.getAttribute('data-finance-screen') !== requestedScreen) return;
              this.stores.financeiro.set({ screenLoading: false });
              if (this.stores.financeiro.state.dataMes !== loadedMesAno) this.stores.financeiro.resetForMonth(loadedMesAno);
              contentEl.setAttribute('data-mes-ano', loadedMesAno);
              responses.forEach((data, index) => {
                  this.stores.financeiro.set({ data: this.mergeFinanceiroSectionData(this.stores.financeiro.state.data, data) });
                  this.stores.financeiro.addLoadedSection(data.secao || sections[index]);
              });
              this.renderFinanceiroContent(contentEl, this.stores.financeiro.state.data);
          } else {
              const res = await fetch('/api/' + path);
              const data = await this.readApiJsonOrThrow(res, 'Falha ao carregar');
              if (appId === 'lista_compras') this.renderListaComprasContent(contentEl, data);
          }
          const savedScroll = Number(this.uiState.windowScrolls?.[appId]);
          const scrollToRestore = Number.isFinite(savedScroll) ? savedScroll : previousScrollTop;
          this.rememberWindowScroll(appId, scrollToRestore);
          this.restoreWindowScroll(appId, contentEl);
      } catch (err) {
          if (appId === 'financeiro' && (contentEl.isConnected === false || this.stores.financeiro.state.loadVersion !== financeRequestVersion)) return;
          this.stores.financeiro.set({ screenLoading: false });
          contentEl.innerHTML = '<div class="app-error"><i class="fas fa-exclamation-triangle"></i> ' + escapeHtml(err.message || 'Erro ao carregar') + '</div>';
      }
  },

  async refreshAppContent(appId) {
      const win = this.openWindows.get(appId);
      if (win) {
          const contentEl = win.querySelector('.window-content');
          if (contentEl) {
              if (appId === 'financeiro') {
                  this.rememberAppCheckpoint('financeiro', {
                      screen: this.normalizeFinanceScreen(contentEl.getAttribute('data-finance-screen')),
                      mesAno: contentEl.getAttribute('data-mes-ano') || this.getMesAnoAtual(),
                  });
              }
              await this.loadAppContent(appId, contentEl);
          }
      }
  },

  closeWindow(windowId) {
      const element = document.getElementById(windowId);
      if (element) {
          const contentEl = element.querySelector('.window-content');
          if (contentEl && contentEl._mesCheckInterval) clearInterval(contentEl._mesCheckInterval);
          if (contentEl && typeof contentEl._cleanup === 'function') contentEl._cleanup();
          const fluxRoot = contentEl && contentEl.querySelector('#fluxograma-root');
          if (fluxRoot && fluxRoot._fluxOnResize) {
              window.removeEventListener('resize', fluxRoot._fluxOnResize);
          }
          element.remove();
          const appId = windowId.replace('window-', '');
          if (appId === 'financeiro') this.stores.financeiro.reset();
          if (appId === 'lista_compras') this.stores.listaCompras.reset();
          this.openWindows.delete(appId);
          this.persistOpenAppsState(this.uiState.lastActiveAppId || appId);
          this.updateStatistics();
      }
  },

  returnHome() {
      const windowIds = Array.from(this.openWindows.keys()).map((appId) => `window-${appId}`);
      windowIds.forEach((windowId) => this.closeWindow(windowId));
      document.body.classList.add('view-apps');
      this.ensureHomeVersionBadge();
      document.getElementById('navApps')?.classList.add('active');
      document.querySelector('nav')?.classList.remove('nav-open');
      this.refreshHomeFinanceSummary({ force: true });
      requestAnimationFrame(() => {
          window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
          document.getElementById('apps')?.scrollIntoView({ behavior: 'auto', block: 'start' });
      });
  },

  goHome(windowId) {
      this.closeWindow(windowId);
      this.returnHome();
  },
};
