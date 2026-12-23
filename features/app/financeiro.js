import { escapeHtml, showAppConfirmation } from './shared.js';
import { SuperAppAuth } from './auth.js';
import { fixaStatusOptimisticPatch, fixaStatusServerPatch, renderFixasList, renderRowActions, splitFixas } from '../financeiro/fixasView.js';
import { patchFixaRowInDom } from '../financeiro/fixasPatch.js';
import { resumoMensalFromData, resumoMensalRowsHtml } from '../financeiro/resumoMensal.js';
import {
  applyFinanceSearch,
  captureFinanceSearchFocus,
  mountFinanceSearch,
  renderFinanceSearchHtml,
  restoreFinanceSearchFocus,
} from '../financeiro/semanticSearchUi.js';
import { canReplicateContaFixaForMes, defaultContaFixaUntilMesAno } from '../financeiro/service/despesaFixaReplication.js';

/** Métodos do SuperApp: financeiro. Aplicados ao protótipo em superApp.js. */
export const financeiroMethods = {
  formatMesAnoLabel(mesAno) {
      const s = String(mesAno || '');
      const m = s.match(/^(\d{4})-(\d{2})$/);
      if (!m) return s;
      return `${m[2]}/${m[1]}`;
  },

  /** Nome do mês em português (ex.: 2026-11 → Novembro). */
  formatMesNome(mesAno) {
      const mod = window.__financeiroPendenciaMes;
      if (mod?.formatMesNome) return mod.formatMesNome(mesAno);
      const s = String(mesAno || '');
      const m = s.match(/^(\d{4})-(\d{2})$/);
      if (!m) return s;
      const nomes = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
      return nomes[Number(m[2]) - 1] || s;
  },

  /** Mês civil seguinte a `YYYY-MM`. */
  getMesAnoProximo(mesAno) {
      const mod = window.__financeiroPendenciaMes;
      if (mod?.getMesAnoProximo) return mod.getMesAnoProximo(mesAno, this.getMesAnoAtual());
      const parts = String(mesAno || '').split('-').map(Number);
      const y = parts[0];
      const m = parts[1];
      if (!y || !m || m < 1 || m > 12) return this.getMesAnoAtual();
      const d = new Date(y, m, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  },

  /** Prefixo gravado na descrição da cópia de pendência mensal. */
  buildPendenciaMesDescricao(baseDescricao, origemMesAno) {
      const mod = window.__financeiroPendenciaMes;
      if (mod?.buildPendenciaMesDescricao) return mod.buildPendenciaMesDescricao(baseDescricao, origemMesAno);
      const base = this.stripPendenciaMesPrefix(baseDescricao) || String(baseDescricao || '').trim() || 'Conta';
      return `[Pendência de ${this.formatMesNome(origemMesAno)}] ${base}`;
  },

  stripPendenciaMesPrefix(descricao) {
      const mod = window.__financeiroPendenciaMes;
      if (mod?.stripPendenciaMesPrefix) return mod.stripPendenciaMesPrefix(descricao);
      const raw = String(descricao || '').trim();
      const m = raw.match(/^\[Pendência de ([^\]]+)\]\s*(.*)$/i);
      return m ? String(m[2] || '').trim() : raw;
  },

  parsePendenciaMesDescricao(descricao) {
      const mod = window.__financeiroPendenciaMes;
      if (mod?.parsePendenciaMesDescricao) return mod.parsePendenciaMesDescricao(descricao);
      const raw = String(descricao || '').trim();
      const m = raw.match(/^\[Pendência de ([^\]]+)\]\s*(.*)$/i);
      if (!m) return { isPendencia: false, mesNome: '', titulo: raw };
      return {
          isPendencia: true,
          mesNome: String(m[1] || '').trim(),
          titulo: String(m[2] || '').trim() || raw,
      };
  },

  formatMoneyBr(value) {
      return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value || 0));
  },

  downloadHtmlReport(filenameBase, htmlContent) {
      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${filenameBase}.html`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
  },

  buildReportHtml({ title, subtitle, summaryRows = [], chartSections = [], tableHeaders = [], tableRows = [] }) {
      const summaryHtml = summaryRows.map((row) => `
                    <div class="summary-card">
                        <div class="summary-label">${escapeHtml(row.label || '')}</div>
                        <div class="summary-value">${escapeHtml(String(row.value || ''))}</div>
                    </div>
                `).join('');
      const chartsHtml = chartSections.map((section) => `
                    <section class="section">
                        <h3>${escapeHtml(section.title || '')}</h3>
                        ${section.img ? `<img src="${section.img}" alt="${escapeHtml(section.title || 'Gráfico')}" />` : '<p>Sem dados para gráfico neste mês.</p>'}
                    </section>
                `).join('');
      const tableHead = tableHeaders.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
      const tableBody = tableRows.length
          ? tableRows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(String(cell ?? ''))}</td>`).join('')}</tr>`).join('')
          : `<tr><td colspan="${Math.max(1, tableHeaders.length)}">Sem dados no período.</td></tr>`;

      return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root{
      --bg:#050b17;
      --bg-soft:#0b1528;
      --card:#0f1b31cc;
      --card-solid:#0f1b31;
      --line:#233556;
      --text:#e6eefc;
      --muted:#9fb1d1;
      --accent:#38bdf8;
      --accent-soft:#0ea5e9;
      --good:#22c55e;
      --warn:#f59e0b;
      --shadow:0 20px 40px rgba(2,8,23,.45);
    }
    @media (prefers-color-scheme: light){
      :root{
        --bg:#edf3ff;
        --bg-soft:#dfe9ff;
        --card:#ffffffde;
        --card-solid:#ffffff;
        --line:#d6e0f2;
        --text:#0f172a;
        --muted:#5b6b86;
        --accent:#0ea5e9;
        --accent-soft:#0284c7;
        --good:#16a34a;
        --warn:#d97706;
        --shadow:0 18px 34px rgba(15,23,42,.12);
      }
    }
    *{box-sizing:border-box}
    html,body{margin:0;padding:0}
    body{
      font-family:'Space Grotesk','Segoe UI',sans-serif;
      color:var(--text);
      background:
        radial-gradient(1000px 500px at 10% -10%, rgba(56,189,248,.16), transparent 65%),
        radial-gradient(900px 500px at 90% -5%, rgba(34,197,94,.12), transparent 60%),
        linear-gradient(180deg,var(--bg),var(--bg-soft));
      min-height:100vh;
      padding:24px;
    }
    .wrap{max-width:1160px;margin:0 auto}
    .hero{
      background:linear-gradient(135deg,rgba(56,189,248,.12),rgba(14,165,233,.04) 45%,rgba(34,197,94,.08));
      border:1px solid var(--line);
      border-radius:18px;
      padding:18px 18px 14px;
      box-shadow:var(--shadow);
      backdrop-filter:blur(6px);
    }
    h1{margin:0;font-size:26px;letter-spacing:.2px}
    .subtitle{color:var(--muted);margin-top:6px}
    .chips{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
    .chip{
      border:1px solid var(--line);
      background:var(--card-solid);
      color:var(--muted);
      border-radius:999px;
      padding:6px 10px;
      font-size:12px;
    }
    .summary{
      display:grid;
      grid-template-columns:repeat(auto-fit,minmax(180px,1fr));
      gap:10px;
      margin:14px 0 0;
    }
    .summary-card{
      background:var(--card);
      border:1px solid var(--line);
      border-radius:14px;
      padding:12px;
      box-shadow:0 6px 18px rgba(2,8,23,.15);
    }
    .summary-label{font-size:12px;color:var(--muted)}
    .summary-value{font-size:20px;font-weight:700;margin-top:2px}
    .section{
      background:var(--card);
      border:1px solid var(--line);
      border-radius:16px;
      padding:14px;
      margin-top:14px;
      box-shadow:0 10px 22px rgba(2,8,23,.2);
    }
    .section h3{
      margin:0 0 10px;
      font-size:15px;
      color:var(--accent);
      letter-spacing:.3px;
    }
    img{
      width:100%;
      height:auto;
      border:1px solid var(--line);
      border-radius:12px;
      background:#fff;
    }
    .table-wrap{
      border:1px solid var(--line);
      border-radius:12px;
      overflow:auto;
      background:var(--card-solid);
    }
    table{width:100%;border-collapse:collapse;min-width:680px}
    th,td{
      border-bottom:1px solid var(--line);
      padding:10px 12px;
      text-align:left;
      font-size:13px;
      vertical-align:top;
    }
    th{
      position:sticky;
      top:0;
      background:linear-gradient(180deg,rgba(56,189,248,.16),rgba(56,189,248,.06));
      color:var(--text);
      font-weight:600;
    }
    tr:nth-child(even) td{background:rgba(148,163,184,.06)}
    .foot{
      margin-top:14px;
      color:var(--muted);
      font-size:12px;
      text-align:right;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="hero">
      <h1>${escapeHtml(title)}</h1>
      <div class="subtitle">${escapeHtml(subtitle)}</div>
      <div class="chips">
        <span class="chip">Resumo mensal</span>
        <span class="chip">Gráficos + dados detalhados</span>
      </div>
      <div class="summary">${summaryHtml}</div>
    </header>
    ${chartsHtml}
    <section class="section">
      <h3>Dados Utilizados</h3>
      <div class="table-wrap">
        <table>
          <thead><tr>${tableHead}</tr></thead>
          <tbody>${tableBody}</tbody>
        </table>
      </div>
    </section>
    <div class="foot">Gerado em ${new Date().toLocaleString('pt-BR')}</div>
  </div>
</body>
</html>`;
  },

  getMesAnoAtual() {
      const fmt = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Sao_Paulo',
          year: 'numeric',
          month: '2-digit',
      });
      const parts = fmt.formatToParts(new Date());
      const map = {};
      parts.forEach((p) => { map[p.type] = p.value; });
      return `${map.year}-${map.month}`;
  },

  /** Mês civil anterior a `YYYY-MM` (ex.: 2026-03 ? 2026-02; 2026-01 ? 2025-12). */
  getMesAnoAnterior(mesAno) {
      const parts = String(mesAno || '').split('-').map(Number);
      const y = parts[0];
      const m = parts[1];
      if (!y || !m || m < 1 || m > 12) return this.getMesAnoAtual();
      const d = new Date(y, m - 2, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  },

  normalizeFinanceScreen(screen) {
      const value = String(screen || '').toLowerCase();
      return ['hub', 'tendencia', 'alertas', 'carne', 'fixas', 'extrato', 'receita', 'poupanca', 'simulador'].includes(value) ? value : 'hub';
  },

  financeSectionsForScreen(screen) {
      const value = this.normalizeFinanceScreen(screen);
      if (['tendencia', 'alertas', 'carne', 'simulador'].includes(value)) return [];
      if (value === 'hub') return ['data', 'poupanca'];
      if (value === 'poupanca') return ['poupanca'];
      return ['data'];
  },

  async navigateFinanceScreen(el, screen) {
      const next = this.normalizeFinanceScreen(screen);
      this.stores.financeiro.set((state) => ({ loadVersion: state.loadVersion + 1, screenLoading: false }));
      el.setAttribute('data-finance-screen', next);
      this.rememberAppCheckpoint('financeiro', {
          screen: next,
          mesAno: el.getAttribute('data-mes-ano') || this.getMesAnoAtual(),
      });
      el.scrollTop = 0;
      this.rememberWindowScroll('financeiro', 0);
      if (next === 'simulador') {
          await this.renderFinanceSimulador(el);
          return;
      }
      if (next === 'carne') {
          this.renderFinanceiroContent(el, this.stores.financeiro.state.data || { mes_ano: el.getAttribute('data-mes-ano') || this.getMesAnoAtual() });
          return;
      }
      const loaded = this.stores.financeiro.state.loadedSections;
      const missing = this.financeSectionsForScreen(next).some((section) => !loaded.has(section));
      if (missing || !this.stores.financeiro.state.data) {
          await this.loadAppContent('financeiro', el);
          el.scrollTop = 0;
          return;
      }
      this.renderFinanceiroContent(el, this.stores.financeiro.state.data);
  },

  async renderFinanceSimulador(el) {
      el.innerHTML = '<div class="app-loading">Carregando simulador...</div>';
      try {
          const mod = await import('../financeiro/simuladorUi.js');
          if (el.getAttribute('data-finance-screen') !== 'simulador') return;
          await mod.renderSimulador(el, { onBack: () => this.navigateFinanceScreen(el, 'hub') });
      } catch (error) {
          el.innerHTML = '<div class="app-error">Não foi possível abrir o simulador.</div>';
          const retry = document.createElement('button');
          retry.textContent = 'Tentar novamente';
          retry.onclick = () => this.renderFinanceSimulador(el);
          el.append(retry);
      }
  },

  getFinanceiroAuthUserId() {
      return SuperAppAuth?.session?.user?.id || '';
  },

  mergeFinanceiroSectionData(current, incoming) {
      const base = current && current.mes_ano === incoming.mes_ano ? current : { mes_ano: incoming.mes_ano };
      return {
          ...base,
          ...incoming,
          dashboard: incoming.dashboard || base.dashboard,
          tabelas: { ...(base.tabelas || {}), ...(incoming.tabelas || {}) },
          poupanca: incoming.poupanca || base.poupanca,
      };
  },

  getFinanceiroOperations() {
      try {
          const parsed = JSON.parse(localStorage.getItem(this.financeiroOperationsStorageKey()) || '[]');
          return Array.isArray(parsed) ? parsed : [];
      } catch (_) {
          return [];
      }
  },

  saveFinanceiroOperations(operations) {
      try {
          localStorage.setItem(this.financeiroOperationsStorageKey(), JSON.stringify(operations));
      } catch (_) {}
  },

  financeiroOperationsStorageKey() {
      const value = this.getFinanceiroAuthUserId() || 'anon';
      let hash = 2166136261;
      for (let index = 0; index < value.length; index += 1) {
          hash ^= value.charCodeAt(index);
          hash = Math.imul(hash, 16777619);
      }
      return `${this.FINANCEIRO_OPERATIONS_KEY}:${(hash >>> 0).toString(16)}`;
  },

  showFinanceiroSyncStatus(message, state = 'pending') {
      if (state === 'success') { clearTimeout(this._financeiroSyncStatusTimer); document.getElementById('financeiroSyncStatus')?.remove(); showAppConfirmation(message); return; }
      let statusEl = document.getElementById('financeiroSyncStatus');
      if (!statusEl) {
          statusEl = document.createElement('div');
          statusEl.id = 'financeiroSyncStatus';
          statusEl.className = 'finance-sync-status';
          statusEl.setAttribute('role', 'status');
          statusEl.setAttribute('aria-live', 'polite');
          document.body.appendChild(statusEl);
      }
      statusEl.className = `finance-sync-status ${state === 'success' ? 'is-success' : (state === 'error' ? 'is-error' : '')}`;
      const icon = state === 'success' ? 'fa-circle-check' : (state === 'error' ? 'fa-triangle-exclamation' : 'fa-arrows-rotate fa-spin');
      statusEl.innerHTML = `<i class="fas ${icon}" aria-hidden="true"></i><span>${escapeHtml(message)}</span>`;
      clearTimeout(this._financeiroSyncStatusTimer);
      const helpers = this.getMotionHelpers();
      if (helpers) {
          try { helpers.animate(statusEl, { opacity: [0, 1], y: [12, 0], scale: [.98, 1] }, { duration: .22, easing: 'ease-out' }); } catch (_) {}
      }
      if (state !== 'pending') {
          this._financeiroSyncStatusTimer = setTimeout(() => {
              const current = document.getElementById('financeiroSyncStatus');
              if (!current) return;
              try {
                  if (helpers) helpers.animate(current, { opacity: [1, 0], y: [0, 8] }, { duration: .18 }).finished.then(() => current.remove());
                  else current.remove();
              } catch (_) { current.remove(); }
          }, state === 'error' ? 6000 : 1800);
      }
  },

  beginFinanceiroOperation({ kind, section, label }) {
      const operation = {
          id: crypto.randomUUID(),
          kind: String(kind || 'alteracao'),
          section: String(section || 'data'),
          label: String(label || 'Alteracao financeira').slice(0, 100),
          startedAt: Date.now(),
          status: 'pending',
      };
      const operations = this.getFinanceiroOperations().filter((item) => item.status !== 'completed');
      operations.push(operation);
      this.saveFinanceiroOperations(operations);
      this.scheduleFinanceiroOperationTimeout(operation);
      this.showFinanceiroSyncStatus('Sincronizando com o banco…');
      return operation;
  },

  finishFinanceiroOperation(operationId) {
      const timer = this.financeiroOperationTimers.get(operationId);
      if (timer) clearTimeout(timer);
      this.financeiroOperationTimers.delete(operationId);
      this.financeiroOperationAlerts = this.financeiroOperationAlerts.filter((item) => item.id !== operationId);
      const remaining = this.getFinanceiroOperations().filter((item) => item.id !== operationId);
      this.saveFinanceiroOperations(remaining);
      const pendingCount = remaining.filter((item) => item.status === 'pending').length;
      this.showFinanceiroSyncStatus(pendingCount ? `${pendingCount} ação(ões) ainda sincronizando…` : 'Alteração confirmada pelo banco.', pendingCount ? 'pending' : 'success');
      this.refreshNotificationBadge();
  },

  failFinanceiroOperation(operation, message, { showNow = true } = {}) {
      const operations = this.getFinanceiroOperations();
      const current = operations.find((item) => item.id === operation.id) || operation;
      current.status = 'failed';
      current.failedAt = Date.now();
      current.message = String(message || 'O banco nao confirmou a operacao.').slice(0, 180);
      this.saveFinanceiroOperations([...operations.filter((item) => item.id !== current.id), current]);
      if (!this.financeiroOperationAlerts.some((item) => item.id === current.id)) {
          this.financeiroOperationAlerts.push(current);
      }
      this.refreshNotificationBadge();
      this.showFinanceiroSyncStatus(current.message, 'error');
      if (showNow) this.showFinanceiroOperationAlert(current);
  },

  scheduleFinanceiroOperationTimeout(operation) {
      const elapsed = Date.now() - Number(operation.startedAt || 0);
      const remaining = Math.max(0, this.FINANCEIRO_OPERATION_TIMEOUT_MS - elapsed);
      const previous = this.financeiroOperationTimers.get(operation.id);
      if (previous) clearTimeout(previous);
      const timer = setTimeout(() => {
          this.financeiroOperationTimers.delete(operation.id);
          const stored = this.getFinanceiroOperations().find((item) => item.id === operation.id);
          if (stored?.status === 'pending') {
              this.failFinanceiroOperation(stored, 'O banco nao confirmou esta acao em ate 2 minutos.');
          }
      }, remaining);
      this.financeiroOperationTimers.set(operation.id, timer);
  },

  restoreFinanceiroOperations() {
      const operations = this.getFinanceiroOperations();
      for (const operation of operations) {
          if (operation.status === 'failed') {
              this.financeiroOperationAlerts.push(operation);
              continue;
          }
          this.scheduleFinanceiroOperationTimeout(operation);
      }
      if (operations.some((item) => item.status === 'pending')) {
          this.showFinanceiroSyncStatus('Aguardando confirmação de ação anterior…');
      }
      this.refreshNotificationBadge();
      const failed = this.financeiroOperationAlerts[0];
      if (failed) setTimeout(() => this.showFinanceiroOperationAlert(failed), 0);
  },

  showFinanceiroOperationAlert(operation) {
      if (document.querySelector(`[data-financeiro-operation-alert="${operation.id}"]`)) return;
      const overlay = document.createElement('div');
      overlay.className = 'app-confirm-overlay';
      overlay.dataset.financeiroOperationAlert = operation.id;
      overlay.innerHTML = `
                    <div class="app-confirm-modal">
                        <h4><i class="fas fa-triangle-exclamation" style="color:#ef4444"></i> Ação financeira não confirmada</h4>
                        <p>${escapeHtml(operation.label)}. ${escapeHtml(operation.message || 'A confirmação do banco foi perdida.')}</p>
                        <p style="font-size:.8rem;color:var(--text-light);">Sincronize para conferir o estado oficial ou volte ao Financeiro para repetir a ação.</p>
                        <div class="app-confirm-actions">
                            <button type="button" class="app-confirm-btn cancel" data-action="finance-op-return">Voltar à ação</button>
                            <button type="button" class="app-confirm-btn confirm" data-action="finance-op-sync">Sincronizar</button>
                        </div>
                    </div>`;
      const openSection = async () => {
          const screen = operation.section === 'poupanca' ? 'poupanca' : 'hub';
          if (!this.openWindows.has('financeiro')) {
              this.rememberAppCheckpoint('financeiro', {
                  screen,
                  mesAno: this.getMesAnoAtual(),
              });
              this.launchApp('financeiro');
              this.finishFinanceiroOperation(operation.id);
              overlay.remove();
              return;
          }
          const contentEl = this.openWindows.get('financeiro')?.querySelector('.window-content');
          if (contentEl) {
              contentEl.setAttribute('data-finance-screen', screen);
              this.stores.financeiro.removeLoadedSection(operation.section || 'data');
              await this.refreshAppContent('financeiro');
          }
          this.finishFinanceiroOperation(operation.id);
          overlay.remove();
      };
      overlay.querySelector('[data-action="finance-op-return"]').onclick = openSection;
      overlay.querySelector('[data-action="finance-op-sync"]').onclick = openSection;
      document.body.appendChild(overlay);
  },

  runFinanceiroBackgroundOperation({ operation, request, onSuccess, onFailure }) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.FINANCEIRO_OPERATION_TIMEOUT_MS);
      void (async () => {
          try {
              const res = await fetch(request.url, { ...request.options, signal: controller.signal });
              const data = await this.readApiJsonOrThrow(res, request.errorMessage || 'Erro na operacao financeira');
              await onSuccess?.(data);
              this.finishFinanceiroOperation(operation.id);
          } catch (error) {
              onFailure?.(error);
              const message = error?.name === 'AbortError'
                  ? 'O banco nao confirmou esta acao em ate 2 minutos.'
                  : (error?.message || 'Falha ao confirmar a acao no banco.');
              this.failFinanceiroOperation(operation, message);
          } finally {
              clearTimeout(timeout);
          }
      })();
  },

  async loadMoreFinanceiroSection(el, section) {
      const sectionData = this.stores.financeiro.state.data?.[section];
      const pagination = sectionData?.pagination;
      if (!pagination?.has_more) return;
      const mesAno = el.getAttribute('data-mes-ano') || this.getMesAnoAtual();
      const nextPage = Number(pagination.page || 1) + 1;
      const res = await fetch(`/api/financeiro?mes_ano=${encodeURIComponent(mesAno)}&secao=${encodeURIComponent(section)}&page=${nextPage}&limit=${Number(pagination.limit || 50)}`, { cache: 'no-store' });
      const incoming = await this.readApiJsonOrThrow(res, 'Falha ao carregar mais registros');
      const currentLogs = Array.isArray(sectionData.logs) ? sectionData.logs : [];
      const incomingLogs = Array.isArray(incoming?.[section]?.logs) ? incoming[section].logs : [];
      incoming[section].logs = [...currentLogs, ...incomingLogs];
      this.stores.financeiro.set({ data: this.mergeFinanceiroSectionData(this.stores.financeiro.state.data, incoming) });
      this.renderFinanceiroContent(el, this.stores.financeiro.state.data);
  },

  async refreshFinanceiroSectionSilently(el, section) {
      const mesAno = el.getAttribute('data-mes-ano') || this.getMesAnoAtual();
      const res = await fetch(`/api/financeiro?mes_ano=${encodeURIComponent(mesAno)}&secao=${encodeURIComponent(section)}`, { cache: 'no-store' });
      const incoming = await this.readApiJsonOrThrow(res, 'Falha ao sincronizar financeiro');
      this.stores.financeiro.set({ data: this.mergeFinanceiroSectionData(this.stores.financeiro.state.data, incoming) });
      this.stores.financeiro.addLoadedSection(section);
      this.renderFinanceiroOptimistic(el, section);
  },

  applyFinanceiroFixedRowOptimistic(el, id, patch) {
      const store = this.stores.financeiro;
      const applied = store.patchFixa(id, patch);
      if (!applied) return null;
      const refresh = () => {
          const rows = store.state.data?.tabelas?.despesas_fixas;
          const deps = {
              escapeHtml,
              money: (value) => this.formatMoneyBr(Number(value || 0)),
              parsePendenciaMesDescricao: (descricao) => this.parsePendenciaMesDescricao(descricao),
          };
          // Atualiza só a linha e os totais; recorre à tela inteira se a linha não estiver visível.
          if (!patchFixaRowInDom(el, rows, id, deps)) this.renderFinanceiroOptimistic(el, 'data');
          // Com busca ativa, reaplica o filtro para a linha movida respeitar o resultado.
          else if (el._finSearch?.fixas) applyFinanceSearch(el, this.financeSearchDeps());
          // Mantém o mapa usado por editar/replicar apontando para a linha atual.
          const itemMap = store.state.view?.itemMap;
          const current = rows?.find((item) => String(item.id) === String(id));
          if (itemMap && current) {
              itemMap.set(`despesa_fixa:${id}`, current);
              if (current.tipo_registro && current.tipo_registro !== 'despesa_fixa') itemMap.set(`${current.tipo_registro}:${id}`, current);
          }
          const renderedRow = [...el.querySelectorAll('[data-finance-row-id]')]
              .find((item) => item.dataset.financeRowId === String(id));
          this.playInteractionFeedback(renderedRow, 'is-status-changing');
      };
      refresh();
      return () => {
          store.patchFixa(id, applied.previous);
          refresh();
      };
  },

  financeiroSectionForType(tipo) {
      if (tipo === 'poupanca' || tipo === 'meta_poupanca') return 'poupanca';
      return 'data';
  },

  /** Dados e formatação usados pela busca semântica das abas fixas e extrato. */
  financeSearchDeps() {
      return {
          rowsFor: (scope) => {
              const tabelas = this.stores.financeiro.state.data?.tabelas || {};
              return (scope === 'fixas' ? tabelas.despesas_fixas : tabelas.gastos_variados) || [];
          },
          money: (value) => this.formatMoneyBr(Number(value || 0)),
      };
  },

  renderFinanceiroOptimistic(el, section) {
      if (!el || !this.stores.financeiro.state.data || !el.isConnected) return;
      if (!this.financeSectionsForScreen(el.getAttribute('data-finance-screen')).includes(section)) return;
      const scrollTop = el.scrollTop;
      this.renderFinanceiroContent(el, this.stores.financeiro.state.data);
      requestAnimationFrame(() => { el.scrollTop = scrollTop; });
  },

  applyFinanceiroRecordOptimistic(el, { method, body }) {
      if (!this.stores.financeiro.state.data) return { rollback: () => {}, reconcile: () => {} };
      const snapshot = typeof structuredClone === 'function'
          ? structuredClone(this.stores.financeiro.state.data)
          : JSON.parse(JSON.stringify(this.stores.financeiro.state.data));
      const originalType = body.original_tipo_registro || body.tipo_registro;
      const targetType = body.tipo_registro;
      const originalSection = this.financeiroSectionForType(originalType);
      const targetSection = this.financeiroSectionForType(targetType);
      const collectionFor = (type) => {
          if (type === 'despesa_fixa') return this.stores.financeiro.state.data.tabelas?.despesas_fixas;
          if (type === 'gasto_variado') return this.stores.financeiro.state.data.tabelas?.gastos_variados;
          if (type === 'receita') return this.stores.financeiro.state.data.tabelas?.receitas;
          if (type === 'poupanca') return this.stores.financeiro.state.data.poupanca?.logs;
          return null;
      };
      const originalCollection = collectionFor(originalType);
      const oldIndex = Array.isArray(originalCollection)
          ? originalCollection.findIndex((item) => String(item.id) === String(body.id))
          : -1;
      const oldRow = oldIndex >= 0 ? originalCollection[oldIndex] : null;
      const oldValue = Number(oldRow?.valor || 0);
      const tempId = body.id || `local-${crypto.randomUUID()}`;
      const optimisticRow = {
          ...(oldRow || {}),
          ...body,
          id: tempId,
          tipo_registro: targetType,
          created_at: body.created_at || oldRow?.created_at || new Date().toISOString(),
      };

      if (targetType === 'meta_poupanca' && method === 'DELETE') {
          if (this.stores.financeiro.state.data.poupanca) this.stores.financeiro.state.data.poupanca.meta_ativa = null;
      } else if (method === 'DELETE') {
          if (oldIndex >= 0) originalCollection.splice(oldIndex, 1);
      } else if (targetType === 'meta_poupanca') {
          this.stores.financeiro.state.data.poupanca ||= { logs: [], total: 0 };
          this.stores.financeiro.state.data.poupanca.meta_ativa = optimisticRow;
      } else {
          if (oldIndex >= 0) originalCollection.splice(oldIndex, 1);
          const targetCollection = collectionFor(targetType);
          if (Array.isArray(targetCollection)) targetCollection.unshift(optimisticRow);
      }

      const newValue = method === 'DELETE' ? 0 : Number(body.valor || 0);
      if (originalType === 'poupanca' && this.stores.financeiro.state.data.poupanca) {
          this.stores.financeiro.state.data.poupanca.total = Math.max(0, Number(this.stores.financeiro.state.data.poupanca.total || 0) - oldValue);
      }
      if (targetType === 'poupanca' && method !== 'DELETE' && this.stores.financeiro.state.data.poupanca) {
          this.stores.financeiro.state.data.poupanca.total = Math.max(0, Number(this.stores.financeiro.state.data.poupanca.total || 0) + newValue);
      }
      const tabelas = this.stores.financeiro.state.data.tabelas || {};
      if (targetSection === 'data' || originalSection === 'data') {
          const receitas = tabelas.receitas || [];
          const variadas = tabelas.gastos_variados || [];
          const fixas = tabelas.despesas_fixas || [];
          const receitasTotal = receitas.reduce((sum, item) => sum + Number(item.valor || 0), 0);
          const variadasTotal = variadas.reduce((sum, item) => sum + Number(item.valor || 0), 0);
          const fixasTotal = fixas.reduce((sum, item) => sum + Number(item.valor || 0), 0);
          this.stores.financeiro.state.data.dashboard = {
              receitas: receitasTotal,
              despesas_fixas: fixasTotal,
              despesas_variadas: variadasTotal,
              despesas_totais: fixasTotal + variadasTotal,
              saldo: receitasTotal - fixasTotal - variadasTotal,
              liquido: receitasTotal - fixasTotal - variadasTotal,
          };
      }

      const visibleSection = targetSection;
      this.renderFinanceiroOptimistic(el, targetSection);
      if (originalSection !== targetSection) this.renderFinanceiroOptimistic(el, originalSection);
      return {
          rollback: () => {
              this.stores.financeiro.set({ data: snapshot });
              this.renderFinanceiroOptimistic(el, targetSection);
              if (originalSection !== targetSection) this.renderFinanceiroOptimistic(el, originalSection);
          },
          reconcile: (serverRow) => {
              if (method === 'DELETE' || !serverRow) return;
              if (targetType === 'meta_poupanca') {
                  this.stores.financeiro.state.data.poupanca.meta_ativa = { ...this.stores.financeiro.state.data.poupanca.meta_ativa, ...serverRow };
                  this.renderFinanceiroOptimistic(el, visibleSection);
                  return;
              }
              const targetCollection = collectionFor(targetType);
              const index = Array.isArray(targetCollection)
                  ? targetCollection.findIndex((item) => String(item.id) === String(tempId))
                  : -1;
              if (index >= 0) targetCollection[index] = { ...targetCollection[index], ...serverRow, tipo_registro: targetType };
              this.renderFinanceiroOptimistic(el, visibleSection);
          },
      };
  },

  renderFinanceiroContent(el, data) {
      data ||= { mes_ano: el.getAttribute('data-mes-ano') || this.getMesAnoAtual() };
      if (el.getAttribute('data-finance-screen') === 'simulador') {
          this.renderFinanceSimulador(el);
          return;
      }
      if (el._mesCheckInterval) clearInterval(el._mesCheckInterval);
      const searchFocus = captureFinanceSearchFocus(el);
      let screen = this.normalizeFinanceScreen(el.getAttribute('data-finance-screen'));
      // Evolução financeira existe só na visão desktop (>= 1024px); no mobile volta para a visão geral.
      const financeDesktopQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 1024px)') : null;
      if (screen === 'tendencia' && financeDesktopQuery && !financeDesktopQuery.matches) screen = 'hub';
      if (financeDesktopQuery && !el._financeTrendMedia) {
          el._financeTrendMedia = true;
          financeDesktopQuery.addEventListener?.('change', (event) => {
              if (!event.matches && el.isConnected && el.getAttribute('data-finance-screen') === 'tendencia') {
                  this.navigateFinanceScreen(el, 'hub');
              }
          });
      }
      el.setAttribute('data-finance-screen', screen);

      const money = (value) => this.formatMoneyBr(Number(value || 0));
      const tabelas = data.tabelas || {};
      const despesasFixas = tabelas.despesas_fixas || [];
      const gastosVariados = tabelas.gastos_variados || [];
      const receitas = tabelas.receitas || [];
      const poupanca = data.poupanca || {};
      const poupancaLogs = poupanca.logs || tabelas.poupanca || [];
      const poupancaPagination = poupanca.pagination || null;
      const poupancaTotal = Number(poupanca.total || 0);
      const poupancaConfigurada = data.poupanca ? poupanca.configurada !== false : true;
      const poupancaMetaConfigurada = data.poupanca ? poupanca.meta_configurada !== false : true;
      const metaAtiva = poupanca.meta_ativa || null;
      const resumoMes = resumoMensalFromData(data);
      const receitasVal = resumoMes.receitas;
      const fixasVal = resumoMes.fixas;
      const variadasVal = resumoMes.variadas;

      const mesAno = data.mes_ano || el.getAttribute('data-mes-ano') || this.getMesAnoAtual();
      const [ano, mes] = mesAno.split('-').map(Number);
      const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
      const currentYear = new Date().getFullYear();
      const fromYear = Math.min(ano, currentYear - 15);
      const toYear = Math.max(ano, currentYear + 2);
      const anos = Array.from({ length: Math.max(1, toYear - fromYear + 1) }, (_, i) => fromYear + i);

      const fmtDataBr = (isoDate) => {
          const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
          return m ? `${m[3]}/${m[2]}/${m[1]}` : '--';
      };
      const fmtHoraBrasilia = (isoStamp) => {
          if (!isoStamp) return '';
          try {
              return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(isoStamp));
          } catch (e) { return ''; }
      };
      const lancDate = (r) => {
          const raw = String((r && (r.data_lancamento || r.created_at)) || '').trim();
          if (!raw) return '';
          if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw.slice(0, 10);
          try {
              const dt = new Date(raw);
              if (Number.isNaN(dt.getTime())) return '';
              return new Intl.DateTimeFormat('en-CA', {
                  timeZone: 'America/Sao_Paulo',
                  year: 'numeric',
                  month: '2-digit',
                  day: '2-digit',
              }).format(dt);
          } catch (e) { return ''; }
      };

      const itemMap = new Map();
      const mapItems = (rows, tipo) => rows.forEach((r) => {
          itemMap.set(`${tipo}:${r.id}`, r);
          if (r.tipo_registro && r.tipo_registro !== tipo) itemMap.set(`${r.tipo_registro}:${r.id}`, r);
      });
      mapItems(despesasFixas, 'despesa_fixa');
      mapItems(gastosVariados, 'gasto_variado');
      mapItems(receitas, 'receita');
      mapItems(poupancaLogs, 'poupanca');

      const rowActions = (row, tipoRegistro, options) => renderRowActions(row, tipoRegistro, options, { escapeHtml });
      const entryDate = (r, withTime = false) => {
          const hora = withTime ? fmtHoraBrasilia(r.created_at) : '';
          return `${escapeHtml(fmtDataBr(lancDate(r)))}${hora ? ` às ${escapeHtml(hora)}` : ''}`;
      };
      const emptyItem = (text) => `<li class="fin-empty">${escapeHtml(text)}</li>`;

      const fixaDeps = { escapeHtml, money, parsePendenciaMesDescricao: (descricao) => this.parsePendenciaMesDescricao(descricao) };
      const {
          pendentes: fixasPendentes,
          pagas: fixasPagas,
          totalPendente: totalPendenteFixas,
          totalPago: totalPagoFixas,
      } = splitFixas(despesasFixas);

      const mkRowGasto = (r) => `<li class="fin-entry" data-finance-row-id="${escapeHtml(String(r.id ?? ''))}">
                        <div class="fin-entry__main">
                            <span class="fin-entry__title" title="${escapeHtml(r.descricao || '')}">${escapeHtml(r.descricao || '')}</span>
                            <span class="fin-entry__meta">${entryDate(r, true)}${rowActions(r, r.tipo_registro || 'gasto_variado')}</span>
                        </div>
                        <div class="fin-entry__side"><span class="fin-entry__value is-neg">- ${money(r.valor)}</span></div>
                    </li>`;
      const mkRowReceita = (r) => `<li class="fin-entry">
                        <div class="fin-entry__main">
                            <span class="fin-entry__title" title="${escapeHtml(r.descricao || '')}">${escapeHtml(r.descricao || '')}</span>
                            <span class="fin-entry__meta">${entryDate(r)}${rowActions(r, r.tipo_registro || 'receita')}</span>
                        </div>
                        <div class="fin-entry__side"><span class="fin-entry__value is-pos">+ ${money(r.valor)}</span></div>
                    </li>`;
      const mkRowPoupanca = (r) => {
          const motivoResgate = String(r.motivo_resgate || '').trim();
          const isResgate = Number(r.valor || 0) < 0 || Boolean(motivoResgate);
          const titulo = isResgate ? 'Resgate' : 'Poupança';
          const descricaoDeposito = isResgate ? '' : String(r.descricao || '').trim();
          const mostrarDescricao = descricaoDeposito && !['Poupança', 'Depósito'].includes(descricaoDeposito);
          const safeId = escapeHtml(String(r.id ?? ''));
          const editBtn = `<button type="button" class="fin-icon-btn" data-action="poupanca-edit" data-id="${safeId}" aria-label="Editar valor e ${isResgate ? 'motivo' : 'descrição'}" title="Editar"><i class="fas fa-pen" aria-hidden="true"></i></button>`;
          const acoes = rowActions(r, 'poupanca', { allowEdit: false }).replace('<span class="fin-entry__actions">', `<span class="fin-entry__actions">${editBtn}`);
          return `<li class="fin-entry">
                        <div class="fin-entry__main">
                            <span class="fin-entry__title" title="${escapeHtml(titulo)}">${escapeHtml(titulo)}</span>
                            <span class="fin-entry__meta">
                                <span class="fin-tag ${isResgate ? 'fin-tag--neg' : 'fin-tag--pos'}">${isResgate ? 'Retirada' : 'Depósito'}</span>
                                ${entryDate(r, true)}
                                ${isResgate && motivoResgate ? `<span>Motivo: ${escapeHtml(motivoResgate)}</span>` : ''}
                                ${mostrarDescricao ? `<span>Descrição: ${escapeHtml(descricaoDeposito)}</span>` : ''}
                                ${acoes}
                            </span>
                        </div>
                        <div class="fin-entry__side"><span class="fin-entry__value ${isResgate ? 'is-neg' : 'is-pos'}">${money(r.valor)}</span></div>
                    </li>`;
      };

      const screenMeta = {
          hub: { title: 'Visão geral', tipo: 'gasto_variado', period: true },
          tendencia: { title: 'Evolução financeira', tipo: 'gasto_variado', period: false },
          alertas: { title: 'Alertas do Financeiro', tipo: 'gasto_variado', period: false },
          carne: { title: 'Carnê', tipo: 'gasto_variado', period: false },
          fixas: { title: 'Despesas fixas', tipo: 'despesa_fixa', period: true },
          extrato: { title: 'Extrato diário', tipo: 'gasto_variado', period: true },
          receita: { title: 'Receitas', tipo: 'receita', period: true },
          poupanca: { title: 'Poupança', tipo: 'poupanca', period: false },
      }[screen];

      const periodHtml = screenMeta.period ? `
                    <div class="fin-period">
                        <select id="financeiro-mes" data-finance-period aria-label="Mês">${meses.map((m, i) => `<option value="${i + 1}" ${(i + 1 === mes) ? 'selected' : ''}>${m}</option>`).join('')}</select>
                        <select id="financeiro-ano" data-finance-period aria-label="Ano">${anos.map((a) => `<option value="${a}" ${(a === ano) ? 'selected' : ''}>${a}</option>`).join('')}</select>
                    </div>` : '';
      const backHtml = screen === 'hub'
          ? ''
          : '<button type="button" class="fin-back" data-action="finance-nav" data-screen="hub" aria-label="Voltar"><i class="fas fa-arrow-left" aria-hidden="true"></i></button>';

      let bodyHtml = '';
      let footerHtml = '';
      if (screen === 'hub') {
          const navRow = (target, icon, label) => `<li><button type="button" class="fin-nav-row" data-action="finance-nav" data-screen="${target}">
                        <i class="fas ${icon} fin-nav-row__icon" aria-hidden="true"></i>
                        <span class="fin-nav-row__label">${label}</span>
                        <i class="fas fa-chevron-right fin-nav-row__chevron" aria-hidden="true"></i>
                    </button></li>`;
          bodyHtml = `
                        <ul class="fin-list" aria-label="Seções do financeiro">
                            ${navRow('fixas', 'fa-house', 'Despesas fixas')}
                            ${navRow('extrato', 'fa-receipt', 'Extrato diário')}
                            ${navRow('receita', 'fa-arrow-trend-up', 'Receitas')}
                            ${navRow('poupanca', 'fa-piggy-bank', 'Poupança')}
                            ${navRow('carne', 'fa-file-invoice-dollar', 'Carnê')}
                            ${navRow('simulador', 'fa-calculator', 'Simulador')}
                            ${navRow('tendencia', 'fa-chart-line', 'Evolução financeira')}
                            ${navRow('alertas', 'fa-bell', 'Alertas')}
                        </ul>
                        <section data-finance-summary-host aria-label="Resumo mensal"><p class="fin-empty" role="status">Carregando resumo mensal…</p></section>`;
      } else if (screen === 'tendencia') {
          bodyHtml = '<section data-finance-trend-host aria-label="Evolução financeira"><p class="fin-empty" role="status">Carregando evolução financeira…</p></section>';
      } else if (screen === 'alertas') {
          bodyHtml = '<section data-finance-alerts-host aria-label="Alertas do Financeiro"><p class="fin-empty" role="status">Carregando alertas…</p></section>';
      } else if (screen === 'carne') {
          bodyHtml = '<section data-finance-carne-host aria-label="Carnê digital"><p class="fin-empty" role="status">Carregando carnê…</p></section>';
      } else if (screen === 'fixas') {
          const importHtml = despesasFixas.length === 0 ? `
                        <div class="fin-callout" role="region" aria-label="Preencher despesas fixas">
                            <p>Este mês ainda não tem despesas fixas. Ao abrir o mês, contas fixas ativas do mês anterior (inclusive na virada do ano) e parcelas do ano são preenchidas automaticamente. Toque abaixo para forçar agora.</p>
                            <button type="button" class="fin-btn fin-btn--ghost" data-action="financeiro-import-fixas-prev-month">Preencher mês automaticamente</button>
                        </div>` : '';
          bodyHtml = `
                        ${importHtml}
                        ${despesasFixas.length ? renderFinanceSearchHtml('fixas') : ''}
                        <div class="list-split" data-list-split="fin-fixas">
                            <div class="list-split__tabs" role="tablist" aria-label="Despesas fixas">
                                <button type="button" role="tab" class="list-split__tab is-active" id="fin-fixas-tab-pendentes" aria-controls="fin-fixas-panel-pendentes" aria-selected="true" data-list-split-tab="0">Pendentes <span class="list-split__count">${fixasPendentes.length}</span></button>
                                <button type="button" role="tab" class="list-split__tab" id="fin-fixas-tab-pagas" aria-controls="fin-fixas-panel-pagas" aria-selected="false" tabindex="-1" data-list-split-tab="1">Pagas <span class="list-split__count">${fixasPagas.length}</span></button>
                            </div>
                            <div class="list-split__track" data-list-split-track>
                                <section class="list-split__panel" id="fin-fixas-panel-pendentes" role="tabpanel" aria-labelledby="fin-fixas-tab-pendentes">
                                    <p class="fin-section-label">Pendentes · ${fixasPendentes.length}</p>
                                    <ul class="fin-list" data-paginate="fin-fixas-pendentes" data-paginate-context="${escapeHtml(mesAno)}" aria-label="Despesas fixas pendentes">${renderFixasList(fixasPendentes, 'pendentes', fixaDeps)}</ul>
                                </section>
                                <section class="list-split__panel" id="fin-fixas-panel-pagas" role="tabpanel" aria-labelledby="fin-fixas-tab-pagas">
                                    <p class="fin-section-label">Pagas · ${fixasPagas.length}</p>
                                    <ul class="fin-list" data-paginate="fin-fixas-pagas" data-paginate-context="${escapeHtml(mesAno)}" aria-label="Despesas fixas pagas">${renderFixasList(fixasPagas, 'pagas', fixaDeps)}</ul>
                                </section>
                            </div>
                        </div>`;
          footerHtml = `
                        <div class="fin-footer__row">
                            <div class="fin-footer__item"><span class="fin-footer__label">Receita do mês</span><span class="fin-footer__value is-pos">${money(receitasVal)}</span></div>
                            <div class="fin-footer__item"><span class="fin-footer__label">Total despesas fixas</span><span class="fin-footer__value is-neg">${money(fixasVal)}</span></div>
                        </div>
                        <div class="fin-footer__tags">
                            <span class="fin-tag fin-tag--pos">Pago ${money(totalPagoFixas)}</span>
                            <span class="fin-tag fin-tag--neg">Pendente ${money(totalPendenteFixas)}</span>
                        </div>`;
      } else if (screen === 'extrato') {
          bodyHtml = `${gastosVariados.length ? renderFinanceSearchHtml('extrato') : ''}<ul class="fin-list" data-paginate="fin-extrato" data-paginate-context="${escapeHtml(mesAno)}" aria-label="Extrato diário">${gastosVariados.length ? gastosVariados.map(mkRowGasto).join('') : emptyItem('Nenhum lançamento em débito / PIX neste mês.')}</ul>`;
          footerHtml = `
                        <div class="fin-footer__row">
                            <div class="fin-footer__item"><span class="fin-footer__label">Receita do mês</span><span class="fin-footer__value is-pos">${money(receitasVal)}</span></div>
                            <div class="fin-footer__item"><span class="fin-footer__label">Total gastos</span><span class="fin-footer__value is-neg">${money(variadasVal)}</span></div>
                        </div>`;
      } else if (screen === 'receita') {
          bodyHtml = `
                        <div class="fin-hero">
                            <div class="fin-hero__label">Receita de ${escapeHtml(this.formatMesAnoLabel(mesAno))}</div>
                            <div class="fin-hero__value is-pos">${money(receitasVal)}</div>
                        </div>
                        <p class="fin-section-label">Entradas</p>
                        <ul class="fin-list" data-paginate="fin-receitas" data-paginate-context="${escapeHtml(mesAno)}" aria-label="Receitas do mês">${receitas.length ? receitas.map(mkRowReceita).join('') : emptyItem('Nenhuma receita neste mês.')}</ul>`;
      } else {
          const metaValor = Number(metaAtiva?.valor_meta || 0);
          const metaPercent = metaValor > 0 ? Math.round(Math.max(0, Math.min(1, poupancaTotal / metaValor)) * 100) : 0;
          const metaRestante = Math.max(0, Math.round((metaValor - poupancaTotal) * 100) / 100);
          const metaInicio = String(metaAtiva?.data_inicio || '').slice(0, 10);
          const metaHtml = metaValor > 0 ? `
                        <div class="fin-meta-line">
                            <div class="fin-meta-line__head">
                                <span class="fin-meta-line__name">${escapeHtml(String(metaAtiva?.nome_meta || '').trim() || 'Meta de poupança')}</span>
                                <span>
                                    <button type="button" class="fin-link-btn" data-action="poupanca-meta-edit">Editar</button>
                                    <button type="button" class="fin-link-btn" data-action="poupanca-meta-delete">Excluir</button>
                                </span>
                            </div>
                            <div class="fin-meta-line__info">${money(poupancaTotal)} de ${money(metaValor)} (${metaPercent}%) · faltam ${money(metaRestante)} · início ${escapeHtml(metaInicio ? this.formatDateBr(metaInicio) : '--')}</div>
                        </div>` : '';
          bodyHtml = `
                        <div class="fin-hero">
                            <div class="fin-hero__label">Total acumulado</div>
                            <div class="fin-hero__value">${money(poupancaTotal)}</div>
                            <div class="fin-hero__actions">
                                <button type="button" class="fin-btn fin-btn--ghost" data-action="poupanca-open-resgate-modal" ${poupancaTotal > 0 ? '' : 'disabled'}>Resgate</button>
                                <button type="button" class="fin-btn fin-btn--ghost" data-action="poupanca-open-meta-modal">Adicionar meta</button>
                            </div>
                        </div>
                        ${poupancaConfigurada ? '' : '<p class="fin-callout">Tabela <code>tb_poupanca</code> não encontrada no Supabase. Crie a tabela para habilitar este módulo.</p>'}
                        ${poupancaMetaConfigurada ? '' : '<p class="fin-callout">Tabela <code>tb_poupanca_metas</code> não encontrada no Supabase. Crie a tabela para habilitar metas.</p>'}
                        ${metaHtml}
                        <p class="fin-section-label">Histórico</p>
                        <ul class="fin-list" data-paginate="fin-poupanca" aria-label="Histórico da poupança">${poupancaLogs.length ? poupancaLogs.map(mkRowPoupanca).join('') : emptyItem('Nenhum lançamento em poupança.')}</ul>`;
      }

      this.stores.financeiro.set({ view: {
          itemMap,
          poupancaTotal,
          meta: metaAtiva ? {
              id: Number(metaAtiva.id || 0),
              nome_meta: String(metaAtiva.nome_meta || '').trim(),
              valor_meta: Number(metaAtiva.valor_meta || 0),
              data_inicio: String(metaAtiva.data_inicio || '').slice(0, 10),
          } : null,
      } });

      if (screen === 'hub' && !this.stores.financeiro.state.screenLoading) {
          const summaryHtml = `
                        <p class="fin-section-label">Resumo de ${escapeHtml(this.formatMesAnoLabel(mesAno))}</p>
                        <ul class="fin-list">${resumoMensalRowsHtml(resumoMes, money)}</ul>`;
          bodyHtml = bodyHtml.replace('<p class="fin-empty" role="status">Carregando resumo mensal…</p>', summaryHtml);
      }
      if (this.stores.financeiro.state.screenLoading && screen !== 'hub') {
          bodyHtml = '<p class="fin-empty" role="status">Carregando dados desta seção…</p>';
          footerHtml = '';
      }
      el.innerHTML = `
                    <div class="finance-module-shell fin-bank" data-screen="${screen}">
                        <div class="fin-topbar">
                            <div class="fin-topbar__inner">
                                ${backHtml}
                                <h2 class="fin-topbar__title">${screenMeta.title}</h2>
                                ${this.stores.financeiro.state.screenLoading || ['hub', 'tendencia', 'alertas', 'carne'].includes(screen) ? '' : `<button type="button" class="fin-topbar__add" data-action="financeiro-open-modal" data-default-tipo="${screenMeta.tipo}" aria-label="Adicionar registro" title="Adicionar registro"><i class="fas fa-plus" aria-hidden="true"></i></button>`}
                                ${periodHtml}
                            </div>
                        </div>
                        <div class="fin-body"><div class="fin-body__inner">${bodyHtml}</div></div>
                        ${footerHtml ? `<div class="fin-footer"><div class="fin-footer__inner">${footerHtml}</div></div>` : ''}
                    </div>
                `;

      if (screen === 'alertas') {
          const alertsHost = el.querySelector('[data-finance-alerts-host]');
          import('../financeiro/alertasUi.js').then(({ renderFinanceAlerts }) => {
              if (alertsHost.isConnected) return renderFinanceAlerts(alertsHost);
          }).catch(() => {
              if (alertsHost.isConnected) alertsHost.textContent = 'Não foi possível abrir os alertas.';
          });
      }
      if (screen === 'poupanca' && poupancaPagination?.has_more && !el._poupancaAutoLoad) {
          // Lista única com rolagem: o restante do histórico entra sozinho, sem botão de paginação.
          el._poupancaAutoLoad = true;
          Promise.resolve()
              .then(() => this.loadMoreFinanceiroSection(el, 'poupanca'))
              .catch((error) => console.warn('Falha ao carregar o restante da poupança:', error))
              .finally(() => { el._poupancaAutoLoad = false; });
      }
      if (screen === 'carne') {
          const carneHost = el.querySelector('[data-finance-carne-host]');
          import('../financeiro/carneUi.js').then(({ renderCarne }) => {
              if (carneHost.isConnected) return renderCarne(carneHost);
          }).catch(() => {
              if (carneHost.isConnected) carneHost.textContent = 'Não foi possível abrir o carnê.';
          });
      }
      if (screen === 'tendencia') {
          const trendHost = el.querySelector('[data-finance-trend-host]');
          import('../financeiro/tendenciaUi.js').then(({ renderFinanceTrend }) => {
              if (!trendHost.isConnected) return;
              return renderFinanceTrend(trendHost, {
                  currentData: this.stores.financeiro.state.loadedSections.has('data') ? this.stores.financeiro.state.data : undefined,
                  year: this.stores.financeiro.state.trendYear,
                  onYearChange: (year) => { this.stores.financeiro.set({ trendYear: year }); },
              });
          }).catch(() => {
              if (trendHost.isConnected) trendHost.textContent = 'Não foi possível abrir o gráfico.';
          });
      }

      const shell = el.querySelector('.fin-bank');
      const footer = el.querySelector('.fin-footer');
      if (el._financeFooterObserver) el._financeFooterObserver.disconnect();
      el._financeFooterObserver = null;
      if (shell) shell.style.setProperty('--fin-footer-h', footer ? `${footer.offsetHeight}px` : '0px');
      if (footer && typeof ResizeObserver === 'function') {
          el._financeFooterObserver = new ResizeObserver(() => {
              shell?.style.setProperty('--fin-footer-h', `${footer.offsetHeight}px`);
          });
          el._financeFooterObserver.observe(footer);
      }

      if (screen === 'fixas' || screen === 'extrato') {
          mountFinanceSearch(el, this.financeSearchDeps());
          restoreFinanceSearchFocus(el, searchFocus);
      }

      if (!el._financeEventsBound) {
          el._financeEventsBound = true;
          el.addEventListener('click', (event) => this.handleFinanceClick(el, event));
          el.addEventListener('change', (event) => {
              if (!event.target.matches('[data-finance-period]')) return;
              const m = el.querySelector('#financeiro-mes')?.value;
              const a = el.querySelector('#financeiro-ano')?.value;
              if (!m || !a) return;
              const nextMesAno = `${a}-${String(m).padStart(2, '0')}`;
              el.setAttribute('data-mes-ano', nextMesAno);
              this.rememberAppCheckpoint('financeiro', {
                  screen: this.normalizeFinanceScreen(el.getAttribute('data-finance-screen')),
                  mesAno: nextMesAno,
              });
              this.refreshAppContent('financeiro');
          });
      }

      let prevMesAno = this.getMesAnoAtual();
      el._mesCheckInterval = setInterval(() => {
          const now = this.getMesAnoAtual();
          if (now !== prevMesAno && el.getAttribute('data-mes-ano') === prevMesAno) {
              el.setAttribute('data-mes-ano', now);
              this.refreshAppContent('financeiro');
          }
          prevMesAno = now;
      }, 60000);
  },

  async handleFinanceClick(el, event) {
      const btn = event.target.closest('[data-action]');
      if (!btn || !el.contains(btn) || btn.disabled) return;
      const view = this.stores.financeiro.state.view || {};
      const action = btn.dataset.action;
      if (action === 'finance-nav') {
          await this.navigateFinanceScreen(el, btn.dataset.screen);
      } else if (action === 'financeiro-open-modal') {
          this.openFinanceiroModal(el, { defaultTipo: btn.dataset.defaultTipo || 'gasto_variado' });
      } else if (action === 'financeiro-edit') {
          const tipo = btn.dataset.tipoRegistro || 'gasto_variado';
          const item = view.itemMap?.get(`${tipo}:${btn.dataset.id}`);
          this.openFinanceiroModal(el, { item, defaultTipo: tipo });
      } else if (action === 'financeiro-delete') {
          await this.submitFinanceiroDelete(btn.dataset.id, btn.dataset.tipoRegistro || 'gasto_variado', el);
      } else if (action === 'financeiro-toggle-status') {
          await this.submitFinanceiroToggleStatus(btn.dataset.id, btn.dataset.statusAtual || 'pendente', el);
      } else if (action === 'financeiro-toggle-pendente-mes') {
          await this.submitFinanceiroTogglePendenteMes(btn.dataset.id, btn.dataset.pendenteMes === 'true', el);
      } else if (action === 'financeiro-load-more') {
          btn.disabled = true;
          try {
              await this.loadMoreFinanceiroSection(el, btn.dataset.section);
          } catch (error) {
              btn.disabled = false;
              await this.showAlert('Financeiro', error.message || 'Erro ao carregar mais registros.');
          }
      } else if (action === 'financeiro-import-fixas-prev-month') {
          await this.importFinanceiroFixasFromPreviousMonth(el);
      } else if (action === 'poupanca-open-meta-modal') {
          this.openPoupancaMetaModal(el);
      } else if (action === 'poupanca-edit') {
          const row = view.itemMap?.get(`poupanca:${btn.dataset.id}`);
          if (row) this.openPoupancaEditModal(el, row, view.poupancaTotal || 0);
      } else if (action === 'poupanca-open-resgate-modal') {
          this.openPoupancaResgateModal(el, view.poupancaTotal || 0);
      } else if (action === 'poupanca-meta-edit' && view.meta) {
          this.openPoupancaMetaModal(el, view.meta);
      } else if (action === 'poupanca-meta-delete' && view.meta?.id > 0) {
          await this.submitFinanceiroMetaDelete(view.meta.id, el);
      }
  },

  async submitFinanceiroMetaSave(el, { editId = 0, nomeMeta, dataInicio, valorMeta } = {}) {
      if (!nomeMeta) { await this.showAlert('Poupança', 'Nome da meta é obrigatório'); return false; }
      if (!(valorMeta > 0)) { await this.showAlert('Poupança', 'Valor da meta precisa ser maior que zero'); return false; }
      const body = {
          ...(editId > 0 ? { id: editId } : {}),
          tipo_registro: 'meta_poupanca',
          nome_meta: nomeMeta,
          data_inicio: dataInicio || this.getBrazilDateIsoFrom(new Date()),
          valor_meta: valorMeta,
      };
      const operation = this.beginFinanceiroOperation({
          kind: editId > 0 ? 'editar_meta' : 'criar_meta',
          section: 'poupanca',
          label: editId > 0 ? 'Editar meta de poupança' : 'Criar meta de poupança',
      });
      const optimistic = this.applyFinanceiroRecordOptimistic(el, { method: editId > 0 ? 'PATCH' : 'POST', body });
      this.runFinanceiroBackgroundOperation({
          operation,
          request: {
              url: '/api/financeiro',
              options: {
                  method: editId > 0 ? 'PATCH' : 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(body),
              },
              errorMessage: 'Erro ao salvar meta',
          },
          onSuccess: optimistic.reconcile,
          onFailure: optimistic.rollback,
      });
      return true;
  },

  async submitFinanceiroMetaDelete(id, el) {
      if (!(await this.showConfirm('Excluir meta', 'Tem certeza que deseja excluir esta meta de poupança?'))) return false;
      const body = { id, tipo_registro: 'meta_poupanca' };
      const operation = this.beginFinanceiroOperation({ kind: 'excluir_meta', section: 'poupanca', label: 'Excluir meta de poupança' });
      const optimistic = this.applyFinanceiroRecordOptimistic(el, { method: 'DELETE', body });
      this.runFinanceiroBackgroundOperation({
          operation,
          request: {
              url: `/api/financeiro?id=${encodeURIComponent(id)}&tipo_registro=meta_poupanca`,
              options: { method: 'DELETE' },
              errorMessage: 'Erro ao excluir meta',
          },
          onFailure: optimistic.rollback,
      });
      return true;
  },

  async readApiErrorMessage(res, fallback = 'Erro na requisição') {
      try {
          const raw = await res.text();
          if (!raw) return fallback;
          try {
              const parsed = JSON.parse(raw);
              if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) return parsed.error.trim();
              if (parsed && typeof parsed.message === 'string' && parsed.message.trim()) return parsed.message.trim();
          } catch (_) {}
          const normalized = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
          return normalized || fallback;
      } catch (_) {
          return fallback;
      }
  },

  async readApiJsonOrThrow(res, fallback = 'Erro na requisição') {
      const raw = await res.text();
      let data = {};
      if (raw) {
          try { data = JSON.parse(raw); } catch (_) { data = {}; }
      }
      if (!res.ok) {
          const msg = (data && (data.error || data.message)) ? String(data.error || data.message) : (raw || fallback);
          throw new Error(msg || fallback);
      }
      return data;
  },

  openPoupancaMetaModal(el, meta = null) {
      const editId = Number(meta?.id || 0);
      const overlay = document.createElement('div');
      overlay.className = 'app-modal-overlay';
      overlay.innerHTML = `
                    <div class="app-modal finance-entry-modal">
                        <h4>${editId > 0
                  ? '<span class="finance-emoji finance-emoji--tilt" aria-hidden="true">✏️</span>Editar meta de poupança'
                  : '<span class="finance-emoji finance-emoji--wiggle" aria-hidden="true">🐷</span>Adicionar meta de poupança'}</h4>
                        <div class="app-form">
                            <div class="app-form-row fin-form-grid">
                                <div class="field">
                                    <label><span class="finance-emoji finance-emoji--wiggle" aria-hidden="true">✍️</span>Descrição</label>
                                    <input type="text" id="poupanca-meta-modal-nome" value="${escapeHtml(String(meta?.nome_meta || ''))}" placeholder="Ex: Reserva de emergência" />
                                </div>
                                <div class="field">
                                    <label><span class="finance-emoji finance-emoji--coin" aria-hidden="true">💵</span>Valor (R$)</label>
                                    <input type="number" step="0.01" id="poupanca-meta-modal-valor" value="${editId > 0 ? Number(meta?.valor_meta || 0) : ''}" />
                                </div>
                                <div class="field">
                                    <label><span class="finance-emoji finance-emoji--float" aria-hidden="true">📅</span>Data de início</label>
                                    <input type="date" id="poupanca-meta-modal-inicio" value="${escapeHtml(String(meta?.data_inicio || this.getBrazilDateIsoFrom(new Date())).slice(0, 10))}" />
                                </div>
                            </div>
                        </div>
                        <div class="app-modal-actions">
                            <button type="button" class="app-btn app-btn-secondary" data-action="modal-cancel"><span class="finance-emoji finance-emoji--wiggle" aria-hidden="true">🚫</span>Cancelar</button>
                            <button type="button" class="app-btn" data-action="modal-save-meta"><span class="finance-emoji finance-emoji--pop" aria-hidden="true">${editId > 0 ? '💾' : '✅'}</span>${editId > 0 ? 'Salvar' : 'Adicionar meta'}</button>
                        </div>
                    </div>
                `;

      const close = () => overlay.remove();
      overlay.querySelector('[data-action="modal-cancel"]').onclick = close;
      overlay.onclick = (e) => { if (e.target === overlay) close(); };
      overlay.querySelector('[data-action="modal-save-meta"]').onclick = async () => {
          const nomeMeta = String(overlay.querySelector('#poupanca-meta-modal-nome')?.value || '').trim();
          const valorMeta = Number(overlay.querySelector('#poupanca-meta-modal-valor')?.value || 0);
          const dataInicio = String(overlay.querySelector('#poupanca-meta-modal-inicio')?.value || this.getBrazilDateIsoFrom(new Date()));
          const ok = await this.submitFinanceiroMetaSave(el, { editId, nomeMeta, dataInicio, valorMeta });
          if (ok) close();
      };
      document.body.appendChild(overlay);
  },

  /** Edita valor e descrição (depósito) ou motivo (retirada) de um lançamento; a data original é mantida. */
  openPoupancaEditModal(el, row, totalAtual = 0) {
      const motivoAtual = String(row?.motivo_resgate || '').trim();
      const isResgate = Number(row?.valor || 0) < 0 || Boolean(motivoAtual);
      const valorAtual = Math.abs(Number(row?.valor || 0));
      const descricaoAtual = String(row?.descricao || '').trim();
      const textoAtual = isResgate ? motivoAtual : (['Poupança', 'Depósito'].includes(descricaoAtual) ? '' : descricaoAtual);
      const textoLabel = isResgate ? 'Motivo' : 'Descrição (opcional)';
      const overlay = document.createElement('div');
      overlay.className = 'app-modal-overlay';
      overlay.innerHTML = `
                    <div class="app-modal finance-entry-modal" role="dialog" aria-modal="true" aria-labelledby="poupanca-edit-title">
                        <h4 id="poupanca-edit-title"><span class="finance-emoji finance-emoji--coin" aria-hidden="true">${isResgate ? '💸' : '🐷'}</span>Editar ${isResgate ? 'retirada' : 'depósito'}</h4>
                        <p class="app-form-note">Lançamento de ${escapeHtml(this.formatDateBr(String(row?.data_lancamento || '').slice(0, 10)) || '--')}. A data não muda.</p>
                        <div class="app-form">
                            <div class="app-form-row fin-form-grid">
                                <div class="field">
                                    <label for="poupanca-edit-valor">Valor (R$)</label>
                                    <input type="number" min="0.01" step="0.01" id="poupanca-edit-valor" inputmode="decimal" value="${valorAtual.toFixed(2)}" />
                                </div>
                                <div class="field">
                                    <label for="poupanca-edit-texto">${textoLabel}</label>
                                    <textarea id="poupanca-edit-texto" maxlength="240" rows="3" placeholder="${isResgate ? 'Ex: Emergência, viagem ou compra planejada' : 'Ex: Sobra do mês, 13º salário'}">${escapeHtml(textoAtual)}</textarea>
                                </div>
                            </div>
                        </div>
                        <div class="app-modal-actions">
                            <button type="button" class="app-btn app-btn-secondary" data-action="modal-cancel">Cancelar</button>
                            <button type="button" class="app-btn" data-action="modal-save-poupanca-edit">Salvar</button>
                        </div>
                    </div>
                `;
      const close = () => overlay.remove();
      overlay.querySelector('[data-action="modal-cancel"]').onclick = close;
      overlay.onclick = (event) => { if (event.target === overlay) close(); };
      const saveButton = overlay.querySelector('[data-action="modal-save-poupanca-edit"]');
      saveButton.onclick = async () => {
          const valor = Math.round(Number(overlay.querySelector('#poupanca-edit-valor')?.value || 0) * 100) / 100;
          const texto = String(overlay.querySelector('#poupanca-edit-texto')?.value || '').trim();
          if (!(valor > 0)) { await this.showAlert('Poupança', 'Informe um valor maior que zero.'); return; }
          if (isResgate && !texto) { await this.showAlert('Poupança', 'Informe o motivo do resgate.'); return; }
          const novoTotal = Number(totalAtual || 0) - Number(row?.valor || 0) + (isResgate ? -valor : valor);
          if (novoTotal < -0.004) { await this.showAlert('Poupança', 'Com essa alteração a poupança ficaria negativa.'); return; }
          saveButton.disabled = true;
          saveButton.textContent = 'Salvando...';
          try {
              const response = await fetch('/api/financeiro', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ acao: 'editar_poupanca', id: row.id, valor, descricao: texto }),
              });
              await this.readApiJsonOrThrow(response, 'Erro ao editar o lançamento');
              close();
              await this.refreshAppContent('financeiro');
          } catch (error) {
              await this.showAlert('Poupança', error.message || 'Erro ao editar o lançamento');
              saveButton.disabled = false;
              saveButton.textContent = 'Salvar';
          }
      };
      document.body.appendChild(overlay);
      window.setTimeout(() => overlay.querySelector('#poupanca-edit-valor')?.focus(), 0);
  },

  openPoupancaResgateModal(el, saldoDisponivel = 0) {
      const saldo = Math.max(0, Number(saldoDisponivel || 0));
      const overlay = document.createElement('div');
      overlay.className = 'app-modal-overlay';
      overlay.innerHTML = `
                    <div class="app-modal finance-entry-modal" role="dialog" aria-modal="true" aria-labelledby="poupanca-resgate-title">
                        <h4 id="poupanca-resgate-title"><span class="finance-emoji finance-emoji--coin" aria-hidden="true">💸</span>Resgate da poupança</h4>
                        <p class="app-form-note">Saldo disponível: <strong>${this.formatMoneyBr(saldo)}</strong></p>
                        <div class="app-form">
                            <div class="app-form-row fin-form-grid">
                                <div class="field">
                                    <label for="poupanca-resgate-valor">Valor do resgate (R$)</label>
                                    <input type="number" min="0.01" max="${saldo.toFixed(2)}" step="0.01" id="poupanca-resgate-valor" inputmode="decimal" />
                                </div>
                                <div class="field">
                                    <label for="poupanca-resgate-motivo">Motivo</label>
                                    <textarea id="poupanca-resgate-motivo" maxlength="240" rows="3" placeholder="Ex: Emergência, viagem ou compra planejada"></textarea>
                                </div>
                            </div>
                        </div>
                        <div class="app-modal-actions">
                            <button type="button" class="app-btn app-btn-secondary" data-action="modal-cancel">Cancelar</button>
                            <button type="button" class="app-btn" data-action="modal-save-resgate">Confirmar resgate</button>
                        </div>
                    </div>
                `;

      const close = () => overlay.remove();
      overlay.querySelector('[data-action="modal-cancel"]').onclick = close;
      overlay.onclick = (event) => { if (event.target === overlay) close(); };
      const saveButton = overlay.querySelector('[data-action="modal-save-resgate"]');
      saveButton.onclick = async () => {
          const valor = Number(overlay.querySelector('#poupanca-resgate-valor')?.value || 0);
          const motivo = String(overlay.querySelector('#poupanca-resgate-motivo')?.value || '').trim();
          if (!(valor > 0)) { await this.showAlert('Poupança', 'Informe um valor de resgate maior que zero.'); return; }
          if (valor > saldo) { await this.showAlert('Poupança', 'O valor do resgate não pode superar o saldo disponível.'); return; }
          if (!motivo) { await this.showAlert('Poupança', 'Informe o motivo do resgate.'); return; }

          saveButton.disabled = true;
          saveButton.textContent = 'Resgatando...';
          try {
              const response = await fetch('/api/financeiro', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                      tipo_registro: 'resgate_poupanca',
                      valor,
                      motivo_resgate: motivo,
                      data_lancamento: this.getBrazilDateIsoFrom(new Date()),
                  }),
              });
              await this.readApiJsonOrThrow(response, 'Erro ao realizar resgate');
              close();
              await this.refreshAppContent('financeiro');
          } catch (error) {
              await this.showAlert('Poupança', error.message || 'Erro ao realizar resgate');
              saveButton.disabled = false;
              saveButton.textContent = 'Confirmar resgate';
          }
      };
      document.body.appendChild(overlay);
      window.setTimeout(() => overlay.querySelector('#poupanca-resgate-valor')?.focus(), 0);
  },

  openFinanceiroModal(el, { item = null, defaultTipo = 'gasto_variado' } = {}) {
      const mesAno = el.getAttribute('data-mes-ano') || this.getMesAnoAtual();
      let initialMesRef = mesAno;
      if (item?.tipo_registro === 'despesa_fixa' && item?.created_at) {
          const iso = String(item.created_at).slice(0, 10);
          if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) initialMesRef = iso.slice(0, 7);
      } else if (item?.data_lancamento) {
          const iso = String(item.data_lancamento).slice(0, 10);
          if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) initialMesRef = iso.slice(0, 7);
      }
      const [ano, mes] = mesAno.split('-').map(Number);
      const pad = (n) => String(n).padStart(2, '0');
      const tipoRegistro = item?.tipo_registro || defaultTipo || 'gasto_variado';
      const metodoPagamentoInit = tipoRegistro === 'gasto_variado'
          ? (String(item?.metodo_pagamento || '').trim() || (item ? 'credito' : 'debito_pix'))
          : 'credito';
      const parcelaTotalInit = Math.max(0, Math.round(Number(item?.parcela_total ?? 0)));
      const parcelaAtualInit = Math.max(0, Math.round(Number(item?.parcela_atual ?? 0)));
      const parcelasCheckedInit = parcelaTotalInit > 0 && parcelaAtualInit > 0 && parcelaAtualInit <= parcelaTotalInit;
      const overlay = document.createElement('div');
      overlay.className = 'app-modal-overlay';
      const initialDateTime = this.getFinanceiroDateTimeLocalValue(item?.created_at || item?.data_lancamento || null);
      const defaultHiddenDate = initialDateTime.slice(0, 10) || this.getBrazilNowDateTime().date;
      overlay.innerHTML = `
                    <div class="app-modal finance-entry-modal">
                        <h4>${item
                  ? '<span class="finance-emoji finance-emoji--tilt" aria-hidden="true">✏️</span>Editar registro financeiro'
                  : '<span class="finance-emoji finance-emoji--pop" aria-hidden="true">✨</span>Novo registro financeiro'}</h4>
                        <p class="app-form-note" id="financeiro-modal-contexto">Mês de referência: <strong>${this.formatMesAnoLabel(mesAno)}</strong></p>
                        <div class="app-form">
                            <div class="app-form-row fin-form-grid">
                                <div class="field"><label><span class="finance-emoji finance-emoji--bounce" aria-hidden="true">🗂️</span>Tipo de registro</label>
                                    <select id="financeiro-modal-tipo">
                                        <option value="despesa_fixa" ${tipoRegistro === 'despesa_fixa' ? 'selected' : ''}>🏠 Despesa fixa</option>
                                        <option value="gasto_variado" ${tipoRegistro === 'gasto_variado' ? 'selected' : ''}>⚡ Débito / pix</option>
                                        <option value="receita" ${tipoRegistro === 'receita' ? 'selected' : ''}>💰 Receita</option>
                                        <option value="poupanca" ${tipoRegistro === 'poupanca' ? 'selected' : ''}>🐷 Poupança</option>
                                    </select>
                                </div>
                                <div class="field" id="financeiro-mes-ref-wrap"><label for="financeiro-modal-mes-ref"><span class="finance-emoji finance-emoji--float" aria-hidden="true">🗓️</span>Mês de competência</label><input type="month" id="financeiro-modal-mes-ref" value="${escapeHtml(initialMesRef)}" /></div>
                                <div class="field" id="financeiro-descricao-wrap"><label><span class="finance-emoji finance-emoji--wiggle" aria-hidden="true">✍️</span>Descrição</label><input type="text" id="financeiro-modal-descricao" value="${escapeHtml(item?.descricao || '')}" /></div>
                                <div class="field"><label><span class="finance-emoji finance-emoji--coin" aria-hidden="true">💵</span>Valor (R$)</label><input type="number" step="0.01" id="financeiro-modal-valor" value="${item ? Number(item.valor || 0) : ''}" /></div>
                                <div class="field" id="financeiro-metodo-wrap" style="display:none;">
                                    <label><span class="finance-emoji finance-emoji--zap" aria-hidden="true">💳</span>Método de pagamento</label>
                                    <select id="financeiro-modal-metodo"></select>
                                </div>
                                <div class="field" id="financeiro-conta-fixa-wrap" style="display:none;">
                                    <label class="finance-conta-fixa-check"><input type="checkbox" id="financeiro-modal-conta-fixa" ${item?.conta_fixa ? 'checked' : ''} /> <span class="finance-emoji finance-emoji--float" aria-hidden="true">🏠</span>Conta fixa</label>
                                    <p class="app-form-note" id="financeiro-conta-fixa-hint" style="margin:0.35rem 0 0;">A partir de jan/2027, ao salvar o sistema pergunta se deseja replicar nome e valor deste mês em diante (conta fixa) ou nas demais parcelas.</p>
                                </div>
                                <div class="field" id="financeiro-parcelas-wrap" style="display:none;">
                                    <label class="finance-parcelas-check"><input type="checkbox" id="financeiro-modal-parcelas" ${parcelasCheckedInit ? 'checked' : ''} /> <span class="finance-emoji finance-emoji--bounce" aria-hidden="true">📑</span>Parcelas</label>
                                </div>
                                <div class="field" id="financeiro-parcela-atual-field" style="display:none;"><label><span class="finance-emoji finance-emoji--tilt" aria-hidden="true">1️⃣</span>Parcela atual</label><input type="number" min="1" step="1" id="financeiro-modal-parcela-atual" value="${parcelasCheckedInit ? String(parcelaAtualInit) : ''}" placeholder="Ex.: 1" /></div>
                                <div class="field" id="financeiro-parcela-total-field" style="display:none;"><label><span class="finance-emoji finance-emoji--tilt" aria-hidden="true">🔢</span>Total de parcelas</label><input type="number" min="1" step="1" id="financeiro-modal-parcela-total" value="${parcelasCheckedInit ? String(parcelaTotalInit) : ''}" placeholder="Ex.: 12" /></div>
                                <div class="field" id="financeiro-data-wrap"><label><span class="finance-emoji finance-emoji--float" aria-hidden="true">📅</span>Data e hora do lançamento</label><input type="datetime-local" id="financeiro-modal-data" value="${escapeHtml(initialDateTime)}" /></div>
                            </div>
                        </div>
                        <div class="app-modal-actions finance-modal-actions">

                            <div class="finance-modal-actions-right">
                                <button type="button" class="app-btn app-btn-secondary" data-action="modal-cancel"><span class="finance-emoji finance-emoji--wiggle" aria-hidden="true">🚫</span>Cancelar</button>
                                <button type="button" class="app-btn" data-action="modal-save"><span class="finance-emoji finance-emoji--pop" aria-hidden="true">${item ? '💾' : '✅'}</span>${item ? 'Salvar' : 'Registrar'}</button>
                            </div>
                        </div>
                    </div>
                `;
      const tipoEl = overlay.querySelector('#financeiro-modal-tipo');
      const dataWrap = overlay.querySelector('#financeiro-data-wrap');
      const descricaoWrap = overlay.querySelector('#financeiro-descricao-wrap');
      const descricaoEl = overlay.querySelector('#financeiro-modal-descricao');
      const dataEl = overlay.querySelector('#financeiro-modal-data');
      const contextoEl = overlay.querySelector('#financeiro-modal-contexto');
      const mesRefWrap = overlay.querySelector('#financeiro-mes-ref-wrap');
      const mesRefEl = overlay.querySelector('#financeiro-modal-mes-ref');
      const metodoWrap = overlay.querySelector('#financeiro-metodo-wrap');
      const metodoEl = overlay.querySelector('#financeiro-modal-metodo');
      const contaFixaWrap = overlay.querySelector('#financeiro-conta-fixa-wrap');
      const contaFixaCb = overlay.querySelector('#financeiro-modal-conta-fixa');
      const parcelasWrap = overlay.querySelector('#financeiro-parcelas-wrap');
      const parcelaAtualField = overlay.querySelector('#financeiro-parcela-atual-field');
      const parcelaTotalField = overlay.querySelector('#financeiro-parcela-total-field');
      const parcelasCb = overlay.querySelector('#financeiro-modal-parcelas');
      const categoriaPayload = (tipo) => {
          if (tipo !== 'gasto_variado' && tipo !== 'receita') return null;
          if (item?.categoria && item?.tipo_registro === tipo) return item.categoria;
          return tipo === 'receita' ? 'Outro' : 'Outros';
      };

      const syncParcelasUI = () => {
          const t = tipoEl.value;
          const showBlk = t === 'despesa_fixa';
          if (contaFixaWrap) contaFixaWrap.style.display = showBlk ? '' : 'none';
          if (parcelasWrap) parcelasWrap.style.display = showBlk ? '' : 'none';
          if (!showBlk) {
              if (parcelaAtualField) parcelaAtualField.style.display = 'none';
              if (parcelaTotalField) parcelaTotalField.style.display = 'none';
              return;
          }
          const showInputs = parcelasCb && parcelasCb.checked;
          if (parcelaAtualField) parcelaAtualField.style.display = showInputs ? '' : 'none';
          if (parcelaTotalField) parcelaTotalField.style.display = showInputs ? '' : 'none';
      };
      if (contaFixaCb) {
          contaFixaCb.addEventListener('change', () => {
              if (contaFixaCb.checked && parcelasCb) {
                  parcelasCb.checked = false;
                  syncParcelasUI();
              }
          });
      }
      if (parcelasCb) {
          parcelasCb.addEventListener('change', () => {
              if (parcelasCb.checked && contaFixaCb) {
                  contaFixaCb.checked = false;
              }
              syncParcelasUI();
          });
      }
      const mesForBounds = () => {
          const v = mesRefEl && mesRefEl.value ? mesRefEl.value.trim() : '';
          if (v && /^\d{4}-\d{2}$/.test(v)) return v;
          return mesAno;
      };
      const setTipoUI = (tipo) => {
          const showDateTime = tipo === 'gasto_variado';
          const descricaoLabel = descricaoWrap ? descricaoWrap.querySelector('label') : null;
          if (descricaoLabel) {
              descricaoLabel.innerHTML = '<span class="finance-emoji finance-emoji--wiggle" aria-hidden="true">✍️</span>Descrição';
          }
          const metodoLabel = metodoWrap ? metodoWrap.querySelector('label') : null;
          if (metodoLabel) {
              metodoLabel.innerHTML = '<span class="finance-emoji finance-emoji--zap" aria-hidden="true">💳</span>Método de pagamento';
          }
          if (metodoEl) {
              const current = String(metodoEl.value || metodoPagamentoInit || 'debito_pix');
              metodoEl.innerHTML = `
                            <option value="debito_pix">⚡ Débito / pix</option>
                            <option value="credito">💳 Crédito</option>
                        `;
              metodoEl.value = (current === 'credito') ? 'credito' : 'debito_pix';
          }
          if (tipo === 'despesa_fixa') {
              if (descricaoWrap) descricaoWrap.style.display = ''; if (descricaoEl) descricaoEl.placeholder = '';
              if (mesRefWrap) mesRefWrap.style.display = '';
              if (metodoWrap) metodoWrap.style.display = 'none';
              dataWrap.style.display = 'none';
              const mr = mesForBounds();
              if (contextoEl) contextoEl.innerHTML = `🏠 A despesa fixa vale para o mês em <strong>${this.formatMesAnoLabel(mr)}</strong> (ajuste no campo abaixo).`;
          } else if (tipo === 'poupanca') {
              if (descricaoWrap) descricaoWrap.style.display = ''; if (descricaoEl) descricaoEl.placeholder = '';
              if (mesRefWrap) mesRefWrap.style.display = 'none';
              if (metodoWrap) metodoWrap.style.display = 'none';
              if (descricaoEl) {
                  if (['Poupança', 'Depósito'].includes(descricaoEl.value.trim())) descricaoEl.value = '';
                  descricaoEl.placeholder = 'Descrição (opcional). Ex: Sobra do mês, 13º salário';
                  descricaoEl.maxLength = 240;
              }
              dataWrap.style.display = 'none';
              if (contextoEl) contextoEl.textContent = '🐷 Registro de poupança (sem filtro mensal).';
          } else {
              if (descricaoWrap) descricaoWrap.style.display = ''; if (descricaoEl) descricaoEl.placeholder = '';
              if (mesRefWrap) mesRefWrap.style.display = tipo === 'receita' ? '' : 'none';
              if (metodoWrap) metodoWrap.style.display = 'none';
              dataWrap.style.display = showDateTime ? '' : 'none';
              if (contextoEl) {
                  if (tipo === 'gasto_variado') {
                      contextoEl.innerHTML = '⚡ Registros em <strong>débito / pix</strong> entram como despesa no mês. Crédito continua sem esse vínculo.';
                  } else {
                      const mr = mesForBounds();
                      contextoEl.innerHTML = `💰 Receita vinculada ao mês de <strong>${this.formatMesAnoLabel(mr)}</strong> (ajuste no campo abaixo).`;
                  }
              }
          }
          syncParcelasUI();
      };
      setTipoUI(tipoEl.value);
      tipoEl.onchange = () => setTipoUI(tipoEl.value);
      if (mesRefEl) mesRefEl.addEventListener('change', () => setTipoUI(tipoEl.value));

      const close = () => overlay.remove();
      overlay.querySelector('[data-action="modal-cancel"]').onclick = close;
      overlay.onclick = (e) => { if (e.target === overlay) close(); };
      overlay.querySelector('[data-action="modal-save"]').onclick = async () => {
          let mesAnoPayload = mesAno;
          const tipoVal = tipoEl.value;
          let dataDate = defaultHiddenDate;
          let dataIso = null;
          if (tipoVal === 'despesa_fixa' || tipoVal === 'receita') {
              const v = mesRefEl && mesRefEl.value ? mesRefEl.value.trim() : '';
              if (!v || !/^\d{4}-\d{2}$/.test(v)) {
                  await this.showAlert('Financeiro', tipoVal === 'receita' ? 'Selecione o mes de competencia da receita.' : 'Selecione o mes de competencia da despesa fixa.');
                  return;
              }
              mesAnoPayload = v;
              dataDate = `${v}-01`;
          } else if (tipoVal === 'gasto_variado') {
              const dataHoraRaw = String(overlay.querySelector('#financeiro-modal-data')?.value || '').trim();
              if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(dataHoraRaw)) {
                  await this.showAlert('Financeiro', 'Informe a data e hora do lançamento.');
                  return;
              }
              dataIso = this.getFinanceiroIsoFromDateTimeLocal(dataHoraRaw);
              if (!dataIso) {
                  await this.showAlert('Financeiro', 'Data e hora inválidas.');
                  return;
              }
              dataDate = dataHoraRaw.slice(0, 10);
              mesAnoPayload = dataDate.slice(0, 7);
          } else {
              mesAnoPayload = dataDate.slice(0, 7);
          }
          const payload = {
              editId: item?.id || '',
              original_tipo_registro: item?.tipo_registro || '',
              tipo_registro: tipoVal,
              descricao: overlay.querySelector('#financeiro-modal-descricao').value.trim(),
              valor: Number(overlay.querySelector('#financeiro-modal-valor').value || 0),
              metodo_pagamento: tipoVal === 'gasto_variado'
                  ? String(metodoEl?.value || 'debito_pix')
                  : null,
              categoria: categoriaPayload(tipoVal),
              data_lancamento: dataDate,
              ...(tipoVal === 'gasto_variado' ? { created_at: dataIso } : {}),
              mesAno: mesAnoPayload,
              conta_fixa: false,
              parcelas: false,
              parcela_atual: null,
              parcela_total: null,
          };
          if (tipoVal === 'despesa_fixa') {
              payload.conta_fixa = !!(contaFixaCb && contaFixaCb.checked);
              payload.parcelas = !!(parcelasCb && parcelasCb.checked);
              if (payload.parcelas) {
                  const pa = parseInt(String(overlay.querySelector('#financeiro-modal-parcela-atual')?.value || ''), 10);
                  const pt = parseInt(String(overlay.querySelector('#financeiro-modal-parcela-total')?.value || ''), 10);
                  if (!Number.isFinite(pa) || !Number.isFinite(pt) || pa < 1 || pt < 1 || pa > pt) {
                      await this.showAlert('Financeiro', 'Informe parcela atual e total de parcelas (a atual não pode ser maior que o total).');
                      return;
                  }
                  payload.parcela_atual = pa;
                  payload.parcela_total = pt;
              }
          }
          if (tipoVal === 'gasto_variado' && metodoEl && !metodoEl.value) {
              metodoEl.value = 'debito_pix';
          }

          // Regra dinâmica: só pergunta se replica conta fixa à frente no mês atual ou futuro (mesAno >= mesAtual).
          // Meses passados alteram apenas aquele mês.
          payload.replicar_futuro = false;
          const mesAtual = this.getMesAnoAtual();
          if (
              tipoVal === 'despesa_fixa'
              && payload.conta_fixa
              && !payload.parcelas
              && canReplicateContaFixaForMes(mesAnoPayload, mesAtual)
          ) {
              const untilMesAno = defaultContaFixaUntilMesAno(mesAnoPayload);
              const mesLabel = this.formatMesAnoLabel(mesAnoPayload);
              const untilLabel = this.formatMesAnoLabel(untilMesAno);
              const wantsReplicate = await this.showConfirm(
                  'Replicar conta fixa?',
                  `Deseja aplicar nome e valor a todos os meses a partir de ${mesLabel} até ${untilLabel}? Meses anteriores não serão alterados.`,
                  { confirmLabel: 'Sim, replicar', cancelLabel: 'Só este mês' }
              );
              payload.replicar_futuro = !!wantsReplicate;
          } else if (
              tipoVal === 'despesa_fixa'
              && payload.parcelas
              && !payload.conta_fixa
              && item?.id
              && canReplicateContaFixaForMes(mesAnoPayload, mesAtual)
          ) {
              const pa = payload.parcela_atual;
              const pt = payload.parcela_total;
              const wantsReplicate = await this.showConfirm(
                  'Replicar nas demais parcelas?',
                  `Deseja aplicar nome e valor às parcelas seguintes (da ${pa} até a ${pt})? Parcelas já passadas não serão alteradas.`,
                  { confirmLabel: 'Sim, replicar', cancelLabel: 'Só esta parcela' }
              );
              payload.replicar_futuro = !!wantsReplicate;
          }

          const saveBtn = overlay.querySelector('[data-action="modal-save"]');
          const modalBox = overlay.querySelector('.app-modal.finance-entry-modal');
          const loadingEl = document.createElement('div');
          loadingEl.className = 'fin-modal-loading-overlay';
          loadingEl.innerHTML = '<div class="fin-modal-loading-overlay__spinner" aria-hidden="true"></div><span class="fin-modal-loading-overlay__label">Salvando...</span>';
          if (modalBox) { modalBox.style.position = 'relative'; modalBox.appendChild(loadingEl); }
          saveBtn.disabled = true;
          let ok = false;
          try {
              ok = await this.submitFinanceiroSave(el, payload);
          } finally {
              loadingEl.remove();
              saveBtn.disabled = false;
          }
          if (ok) close();
      };
      document.body.appendChild(overlay);
  },

  async submitFinanceiroSave(el, payload = null, options = {}) {
      const editId = String(payload?.editId || '').trim();
      const tipoRegistro = String(payload?.tipo_registro || '').trim();
      const descricao = String(payload?.descricao || '').trim();
      const valor = Number(payload?.valor || 0);
      const categoria = payload?.categoria || null;
      const dataLanc = String(payload?.data_lancamento || '');
      const mesAno = payload?.mesAno || el.getAttribute('data-mes-ano') || this.getMesAnoAtual();
      if (!['despesa_fixa', 'gasto_variado', 'receita', 'poupanca'].includes(tipoRegistro)) { await this.showAlert('Financeiro', 'Tipo de registro inválido'); return false; }
      if (tipoRegistro !== 'poupanca' && !descricao) { await this.showAlert('Financeiro', 'Descrição é obrigatória'); return false; }
      if (tipoRegistro !== 'despesa_fixa' && tipoRegistro !== 'poupanca') {
          const [yy, mm] = mesAno.split('-').map(Number);
          const [dy, dm] = dataLanc.split('-').map(Number);
          if (dy !== yy || dm !== mm) {
              await this.showAlert('Financeiro', 'A data do lançamento precisa estar dentro do mês selecionado.');
              return false;
          }
      }
          const requestBody = {
              tipo_registro: tipoRegistro,
              original_tipo_registro: payload?.original_tipo_registro || '',
              descricao: tipoRegistro === 'poupanca' ? (descricao || 'Poupança') : descricao,
              valor,
              mes_ano: mesAno,
          };
          if (payload?.created_at) requestBody.created_at = payload.created_at;
      if (tipoRegistro === 'despesa_fixa' && !editId) requestBody.status = 'pendente';
      else if (tipoRegistro === 'poupanca') {
          requestBody.data_lancamento = dataLanc;
      } else if (tipoRegistro !== 'despesa_fixa') {
          requestBody.categoria = categoria;
          requestBody.data_lancamento = dataLanc;
      }
      if (tipoRegistro === 'despesa_fixa') {
          requestBody.conta_fixa = !!payload?.conta_fixa;
          requestBody.parcelas = !!payload?.parcelas;
          if (requestBody.parcelas) {
              requestBody.parcela_atual = payload.parcela_atual;
              requestBody.parcela_total = payload.parcela_total;
          }
          if (payload?.replicar_futuro) requestBody.replicar_futuro = true;
      } else if (tipoRegistro === 'gasto_variado') {
          requestBody.metodo_pagamento = String(payload?.metodo_pagamento || 'debito_pix').trim() || 'debito_pix';
      }
      if (editId) requestBody.id = editId;
      if ((tipoRegistro === 'despesa_fixa' || tipoRegistro === 'gasto_variado' || tipoRegistro === 'receita') && mesAno) {
          el.setAttribute('data-mes-ano', mesAno);
      }
      const section = this.financeiroSectionForType(tipoRegistro);
      const operation = this.beginFinanceiroOperation({
          kind: editId ? 'editar_registro' : 'criar_registro',
          section,
          label: editId ? 'Editar registro financeiro' : 'Criar registro financeiro',
      });
      const optimistic = this.applyFinanceiroRecordOptimistic(el, { method: editId ? 'PATCH' : 'POST', body: requestBody });
      this.runFinanceiroBackgroundOperation({
          operation,
          request: {
              url: '/api/financeiro',
              options: {
                  method: editId ? 'PATCH' : 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(requestBody),
              },
              errorMessage: 'Erro ao salvar',
          },
          onSuccess: optimistic.reconcile,
          onFailure: optimistic.rollback,
      });
      return true;
  },

  async importFinanceiroFixasFromPreviousMonth(el) {
      const mesAtual = el.getAttribute('data-mes-ano') || this.getMesAnoAtual();
      const labelAtual = this.formatMesAnoLabel(mesAtual);
      const okConfirm = await this.showConfirm(
          'Preencher despesas fixas',
          `Contas fixas ativas do mês anterior e parcelas do ano serão geradas para ${labelAtual}. Séries encerradas não voltam. Deseja continuar?`
      );
      if (!okConfirm) return;
      const button = el.querySelector('[data-action="financeiro-import-fixas-prev-month"]');
      const previousLabel = button?.textContent || '';
      if (button) {
          button.disabled = true;
          button.textContent = 'Preenchendo em segundo plano…';
      }
      const operation = this.beginFinanceiroOperation({ kind: 'materializar_fixas', section: 'data', label: 'Preencher despesas fixas do mês' });
      this.runFinanceiroBackgroundOperation({
          operation,
          request: {
              url: '/api/financeiro',
              options: {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ acao: 'materializar_despesas_fixas', mes_ano: mesAtual }),
              },
              errorMessage: 'Erro ao preencher despesas fixas',
          },
          onSuccess: async () => {
              await this.refreshFinanceiroSectionSilently(el, 'data');
          },
          onFailure: () => {
              if (button) {
                  button.disabled = false;
                  button.textContent = previousLabel;
              }
          },
      });
  },

  async submitFinanceiroDelete(id, tipoRegistro, el) {
      if (!(await this.showConfirm('Excluir registro', 'Tem certeza que deseja excluir este registro financeiro?'))) return;
      const body = { id, tipo_registro: tipoRegistro };
      const operation = this.beginFinanceiroOperation({
          kind: 'excluir_registro',
          section: this.financeiroSectionForType(tipoRegistro),
          label: 'Excluir registro financeiro',
      });
      const optimistic = this.applyFinanceiroRecordOptimistic(el, { method: 'DELETE', body });
      this.runFinanceiroBackgroundOperation({
          operation,
          request: {
              url: `/api/financeiro?id=${encodeURIComponent(id)}&tipo_registro=${encodeURIComponent(tipoRegistro)}`,
              options: { method: 'DELETE' },
              errorMessage: 'Erro ao excluir',
          },
          onFailure: optimistic.rollback,
      });
  },

  async submitFinanceiroToggleStatus(id, statusAtual, el) {
      const nextStatus = String(statusAtual || '').toLowerCase() === 'pago' ? 'pendente' : 'pago';
      const operationKey = `fixa:${id}`;
      if (!this.stores.financeiro.beginPending(operationKey)) return;
      const currentRow = (this.stores.financeiro.state.data?.tabelas?.despesas_fixas || [])
          .find((row) => String(row?.id) === String(id));
      const rollback = this.applyFinanceiroFixedRowOptimistic(el, id, fixaStatusOptimisticPatch(currentRow, nextStatus));
      const operation = this.beginFinanceiroOperation({ kind: 'alterar_status', section: 'data', label: 'Alterar status da despesa fixa' });
      this.runFinanceiroBackgroundOperation({
          operation,
          request: {
              url: '/api/financeiro',
              options: {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                      id,
                      tipo_registro: 'despesa_fixa',
                      status: nextStatus,
                  }),
              },
              errorMessage: 'Erro ao atualizar status',
          },
          onSuccess: (saved) => {
              // O servidor decide a pendência do mês ao desmarcar; alinha a linha se divergiu.
              const reconcile = fixaStatusServerPatch(
                  (this.stores.financeiro.state.data?.tabelas?.despesas_fixas || []).find((row) => String(row?.id) === String(id)),
                  saved,
              );
              if (reconcile) this.applyFinanceiroFixedRowOptimistic(el, id, reconcile);
              this.stores.financeiro.endPending(operationKey);
          },
          onFailure: () => {
              rollback?.();
              this.stores.financeiro.endPending(operationKey);
          },
      });
  },

  async submitFinanceiroTogglePendenteMes(id, pendenteMesAtual, el) {
      const nextFlag = !(pendenteMesAtual === true || pendenteMesAtual === 'true');
      const mesAno = el.getAttribute('data-mes-ano') || this.getMesAnoAtual();
      const nextMesAno = this.getMesAnoProximo(mesAno);
      let replicateNext = false;
      if (nextFlag) {
          const mesNome = this.formatMesNome(mesAno);
          replicateNext = await this.showConfirm(
              'Replicar para o próximo mês?',
              `Deseja copiar esta conta para ${this.formatMesAnoLabel(nextMesAno)} como pendência de ${mesNome}?`,
              { confirmLabel: 'Sim', cancelLabel: 'Não' }
          );
      }

      const operationKey = `fixa:${id}`;
      if (!this.stores.financeiro.beginPending(operationKey)) return;
      const rollback = this.applyFinanceiroFixedRowOptimistic(el, id, {
          pendente_mes: nextFlag,
          ...(nextFlag ? { status: 'pendente' } : {}),
      });
      const view = this.stores.financeiro.state.view || {};
      const sourceItem = view.itemMap?.get(`despesa_fixa:${id}`) || null;
      const operation = this.beginFinanceiroOperation({ kind: 'alterar_pendencia', section: 'data', label: 'Alterar pendência mensal' });
      this.runFinanceiroBackgroundOperation({
          operation,
          request: {
              url: '/api/financeiro',
              options: {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                      id,
                      tipo_registro: 'despesa_fixa',
                      pendente_mes: nextFlag,
                      ...(nextFlag ? { status: 'pendente' } : {}),
                  }),
              },
              errorMessage: 'Erro ao atualizar pendência do mês',
          },
          onSuccess: async () => {
              this.stores.financeiro.endPending(operationKey);
              if (!replicateNext || !sourceItem) return;
              try {
                  await this.replicatePendenciaMesParaProximo(el, sourceItem, mesAno, nextMesAno);
              } catch (err) {
                  await this.showAlert('Financeiro', err.message || 'Pendência marcada, mas não foi possível copiar para o próximo mês.');
              }
          },
          onFailure: () => {
              rollback?.();
              this.stores.financeiro.endPending(operationKey);
          },
      });
  },

  async replicatePendenciaMesParaProximo(el, sourceItem, origemMesAno, destinoMesAno) {
      const valor = Number(sourceItem?.valor || 0);
      if (!(valor > 0)) throw new Error('Valor inválido para replicar a pendência.');
      const descricao = this.buildPendenciaMesDescricao(sourceItem?.descricao, origemMesAno);

      // Evita segunda cópia se o próximo mês já tem a mesma pendência.
      try {
          const res = await fetch(`/api/financeiro?mes_ano=${encodeURIComponent(destinoMesAno)}&secao=data`, { cache: 'no-store' });
          const data = await this.readApiJsonOrThrow(res, 'Falha ao conferir o próximo mês');
          const existing = data?.tabelas?.despesas_fixas || [];
          const already = existing.some((row) => String(row?.descricao || '').trim() === descricao);
          if (already) return;
      } catch (_) { /* segue com a criação */ }

      const createRes = await fetch('/api/financeiro', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
              tipo_registro: 'despesa_fixa',
              descricao,
              valor,
              mes_ano: destinoMesAno,
              status: 'pendente',
              conta_fixa: false,
              parcelas: false,
              pendente_mes: false,
          }),
      });
      await this.readApiJsonOrThrow(createRes, 'Erro ao copiar pendência para o próximo mês');

      // Se o usuário já estiver no mês destino, atualiza a lista.
      if ((el.getAttribute('data-mes-ano') || '') === destinoMesAno) {
          await this.refreshFinanceiroSectionSilently(el, 'data');
      }
  },
};
