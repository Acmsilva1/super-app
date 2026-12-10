import { escapeHtml } from './shared.js';

/** Métodos do SuperApp: dialogs. Aplicados ao protótipo em superApp.js. */
export const dialogMethods = {
  // ============================================
  // DIÁLOGOS DE CONFIRMAÇÃO PERSONALIZADOS
  // ============================================
  async showConfirm(title, message, { confirmLabel = 'Confirmar', cancelLabel = 'Cancelar' } = {}) {
      return new Promise((resolve) => {
          const overlay = document.createElement('div');
          overlay.className = 'app-confirm-overlay';
          overlay.innerHTML = `
                        <div class="app-confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="app-confirm-title" aria-describedby="app-confirm-message">
                            <h4 id="app-confirm-title"><i class="fas fa-exclamation-triangle" style="color:#ef4444" aria-hidden="true"></i> ${escapeHtml(title)}</h4>
                            <p id="app-confirm-message">${escapeHtml(message)}</p>
                            <div class="app-confirm-actions">
                                <button type="button" class="app-confirm-btn cancel">${escapeHtml(cancelLabel)}</button>
                                <button type="button" class="app-confirm-btn confirm">${escapeHtml(confirmLabel)}</button>
                            </div>
                        </div>
                    `;

          const onKey = (e) => { if (e.key === 'Escape') cleanup(false); };
          const cleanup = (result) => {
              document.removeEventListener('keydown', onKey);
              overlay.remove();
              resolve(result);
          };

          overlay.querySelector('.cancel').onclick = () => cleanup(false);
          overlay.querySelector('.confirm').onclick = () => cleanup(true);
          overlay.onclick = (e) => { if (e.target === overlay) cleanup(false); };
          document.addEventListener('keydown', onKey);

          document.body.appendChild(overlay);
          overlay.querySelector('.cancel').focus();
      });
  },

  async showAlert(title, message, { confirmLabel = 'OK' } = {}) {
      return new Promise((resolve) => {
          const overlay = document.createElement('div');
          overlay.className = 'app-confirm-overlay';
          overlay.innerHTML = `
                        <div class="app-confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="app-alert-title" aria-describedby="app-alert-message">
                            <h4 id="app-alert-title"><i class="fas fa-circle-info" style="color:#3b82f6" aria-hidden="true"></i> ${escapeHtml(title || 'Aviso')}</h4>
                            <p id="app-alert-message" style="white-space:pre-wrap">${escapeHtml(message || '')}</p>
                            <div class="app-confirm-actions">
                                <button type="button" class="app-confirm-btn confirm">${escapeHtml(confirmLabel)}</button>
                            </div>
                        </div>
                    `;
          const onKey = (e) => { if (e.key === 'Escape' || e.key === 'Enter') cleanup(); };
          const cleanup = () => {
              document.removeEventListener('keydown', onKey);
              overlay.remove();
              resolve();
          };
          overlay.querySelector('.confirm').onclick = cleanup;
          overlay.onclick = (e) => { if (e.target === overlay) cleanup(); };
          document.addEventListener('keydown', onKey);
          document.body.appendChild(overlay);
          overlay.querySelector('.confirm').focus();
      });
  },

  showUndoToast(message, { onUndo = null, onExpire = null, duration = 5000 } = {}) {
      this.flushUndoToast();
      if (!this._undoPagehideBound) {
          this._undoPagehideBound = true;
          window.addEventListener('pagehide', () => { this.flushUndoToast(); });
      }
      const toast = document.createElement('div');
      toast.className = 'app-undo-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      toast.innerHTML = `<span class="app-undo-toast__msg">${escapeHtml(message)}</span><button type="button" class="app-undo-toast__btn">Desfazer</button>`;
      let settled = null;
      const finish = (undone) => {
          if (settled) return settled;
          clearTimeout(timer);
          toast.remove();
          if (this._undoToast === toast) this._undoToast = null;
          settled = Promise.resolve().then(() => (undone ? onUndo?.() : onExpire?.()));
          return settled;
      };
      toast._finish = finish;
      toast.querySelector('.app-undo-toast__btn').onclick = () => finish(true);
      const timer = setTimeout(() => finish(false), duration);
      this._undoToast = toast;
      document.body.appendChild(toast);
  },

  flushUndoToast() {
      return this._undoToast?._finish ? this._undoToast._finish(false) : Promise.resolve();
  },
};
