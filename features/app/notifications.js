import { escapeHtml } from './shared.js';

/** Métodos do SuperApp: notifications. Aplicados ao protótipo em superApp.js. */
export const notificationMethods = {
  notificationItemKey(item) {
      return [item?.source || '', item?.date || '', item?.time || '', item?.title || '', item?.details || ''].join('||');
  },

  loadDismissedNotifications(targetDate) {
      let parsed = null;
      try {
          const raw = localStorage.getItem(this.NOTIFICATION_DISMISS_KEY);
          parsed = raw ? JSON.parse(raw) : null;
      } catch (e) {
          parsed = null;
      }
      if (parsed && parsed.targetDate === targetDate && Array.isArray(parsed.keys)) {
          this.notificationDismissed = { targetDate, keys: parsed.keys };
          return;
      }
      this.notificationDismissed = { targetDate, keys: [] };
      this.saveDismissedNotifications();
  },

  saveDismissedNotifications() {
      try {
          localStorage.setItem(this.NOTIFICATION_DISMISS_KEY, JSON.stringify(this.notificationDismissed));
      } catch (e) {}
  },

  clearEventNotifications() {
      const currentItems = this.notificationItems || [];
      const currentKeys = currentItems.map((item) => this.notificationItemKey(item));
      const merged = new Set([...(this.notificationDismissed.keys || []), ...currentKeys]);
      this.notificationDismissed.keys = Array.from(merged);
      this.saveDismissedNotifications();
      this.notificationItems = [];
      this.refreshNotificationBadge();
  },

  startNotificationCenter() {
      this.refreshEventNotifications();
      if (this.notificationTimer) clearInterval(this.notificationTimer);
      this.notificationTimer = setInterval(() => this.refreshEventNotifications(), 5 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') this.refreshEventNotifications();
      });
  },

  async refreshEventNotifications() {
      const today = this.getBrazilDateIsoFrom(new Date());
      const tomorrow = this.addDaysToIso(today, 1);
      this.loadDismissedNotifications(tomorrow);
      try {
          const dismissed = new Set(this.notificationDismissed.keys || []);
          this.notificationItems = []
              .filter((item) => !dismissed.has(this.notificationItemKey(item)))
              .sort((a, b) => {
              const ta = (a.time || '23:59');
              const tb = (b.time || '23:59');
              if (ta === tb) return a.source.localeCompare(b.source);
              return ta.localeCompare(tb);
          });
      } catch (err) {
          console.error('Erro ao carregar notificações de eventos:', err);
          this.notificationItems = [];
      }
      this.refreshNotificationBadge();
  },

  refreshNotificationBadge() {
      const badge = document.getElementById('notificationBadge');
      if (!badge) return;
      const pwaPending = window._superappPwaUpdatePending === true;
      const hasEvents = (this.notificationItems || []).length > 0 || (this.financeiroOperationAlerts || []).length > 0;
      if (pwaPending || hasEvents) badge.classList.add('visible');
      else badge.classList.remove('visible');
  },

  formatDateBr(isoDate) {
      const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!m) return isoDate || '';
      return `${m[3]}/${m[2]}/${m[1]}`;
  },

  openNotificationsModal() {
      const items = [...(this.notificationItems || [])];
      for (const operation of this.financeiroOperationAlerts || []) {
          items.unshift({
              source: 'financeiro',
              date: '',
              time: '',
              title: operation.label || 'Ação financeira não confirmada',
              details: operation.message || 'Abra o Financeiro para sincronizar ou repetir a ação.',
          });
      }
      const hasEventItems = items.length > 0;
      if (window._superappPwaUpdatePending === true) {
          items.unshift({
              source: 'sistema',
              date: '',
              time: '',
              title: 'Nova versão do app disponível',
              details: 'Use o botão Atualizar no aviso exibido na tela.'
          });
      }
      const overlay = document.createElement('div');
      overlay.className = 'app-modal-overlay';
      const content = items.length
          ? `<ul class="app-list" style="max-height:50vh;overflow:auto;border:1px solid var(--border-color);border-radius:8px;">
                        ${items.map((item, idx) => {
                  const modulo = 'Sistema';
                  const quando = [this.formatDateBr(item.date), item.time].filter(Boolean).join(' - ');
                  const detalhes = [modulo, quando, item.details].filter(Boolean).join(' | ');
                  return `<li><div><strong>${idx + 1}. ${escapeHtml(item.title || '')}</strong><br/><span style="font-size:0.8rem;color:#9ca3af;">${escapeHtml(detalhes)}</span></div></li>`;
              }).join('')}
                       </ul>`
          : '<p style="font-size:0.9rem;color:var(--text-light);">Nenhum evento para amanhã.</p>';
      overlay.innerHTML = `
                    <div class="app-modal" style="width:min(680px,calc(100vw - 2rem));">
                        <h4>Notificações de eventos</h4>
                        ${content}
                        <div class="app-modal-actions">
                            ${hasEventItems ? '<button type="button" class="app-btn app-btn-secondary" data-action="clear-notifications">Limpar notificações</button>' : ''}
                            <button type="button" class="app-btn app-btn-secondary" data-action="close-notifications">Fechar</button>
                        </div>
                    </div>
                `;
      if (hasEventItems) {
          overlay.querySelector('[data-action="clear-notifications"]').onclick = () => {
              this.clearEventNotifications();
              overlay.remove();
          };
      }
      overlay.querySelector('[data-action="close-notifications"]').onclick = () => overlay.remove();
      overlay.onclick = (evt) => { if (evt.target === overlay) overlay.remove(); };
      document.body.appendChild(overlay);
  },
};
