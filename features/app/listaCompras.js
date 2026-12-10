import { escapeHtml, showAppConfirmation } from './shared.js';
import {
  categoriaSlug, defaultCategorias, filterRows, groupRows, isComprado, itemMeta, qtyTag, renderItemRow,
  renderListaScreen, sortRows,
} from '../lista_compras/view.js';

/** Métodos do SuperApp: listaCompras. Aplicados ao protótipo em superApp.js. */
export const listaComprasMethods = {
  isListaComprasComprado(val) { return isComprado(val); },

  getListaComprasCategorias() { return defaultCategorias(); },

  sortListaComprasRows(rows) { return sortRows(rows); },

  filterListaComprasRows(rows, filtro) { return filterRows(rows, filtro); },

  getListaComprasCategoriaSlug(categoria) { return categoriaSlug(categoria); },

  getListaComprasQtyTag(r) { return qtyTag(r); },

  getListaComprasItemMeta(r) { return itemMeta(r); },

  renderListaComprasItemRow(r) { return renderItemRow(r); },

  renderListaComprasContent(el, data) {
      const store = this.stores.listaCompras;
      const rows = Array.isArray(data?.rows) ? data.rows : (Array.isArray(data?.itens) ? data.itens : []);
      store.set({ rows });
      if (Array.isArray(data?.categorias) && data.categorias.length) store.set({ categorias: data.categorias });
      el.innerHTML = renderListaScreen(store.state);
      const shell = el.querySelector('.lc-shell');
      const footer = el.querySelector('.fin-footer');
      if (el._listaFooterObserver) el._listaFooterObserver.disconnect();
      el._listaFooterObserver = null;
      if (shell && footer) {
          shell.style.setProperty('--fin-footer-h', `${footer.offsetHeight}px`);
          if (typeof ResizeObserver === 'function') {
              el._listaFooterObserver = new ResizeObserver(() => shell.style.setProperty('--fin-footer-h', `${footer.offsetHeight}px`));
              el._listaFooterObserver.observe(footer);
          }
      }
      this.bindListaComprasEvents(el);
      this.bindListaComprasDrag(el);
  },

  rerenderListaCompras(el, changedId = null) {
      const previousScrollTop = el.scrollTop || 0;
      this.renderListaComprasContent(el, { rows: this.stores.listaCompras.state.rows });
      el.scrollTop = previousScrollTop;
      if (changedId !== null) {
          const changedRow = [...el.querySelectorAll('.lc-item[data-id]')]
              .find((item) => item.dataset.id === String(changedId));
          this.playInteractionFeedback(changedRow, 'is-state-changing');
      }
  },

  bindListaComprasEvents(el) {
      if (el._listaEventsBound) return;
      el._listaEventsBound = true;
      el.addEventListener('change', (event) => {
          const chk = event.target.closest('[data-lista-check]');
          if (chk) {
              this.submitListaSetComprado(chk.dataset.id, chk.checked, el);
              return;
          }
          const text = event.target.closest('[data-lista-text]');
          if (text) this.submitListaRenameItem(text, el);
      });
      el.addEventListener('keydown', (event) => {
          const text = event.target.closest('[data-lista-text]');
          if (text && event.key === 'Enter') {
              event.preventDefault();
              text.blur();
          }
      });
      el.addEventListener('click', (event) => {
          if (event.target.closest('[data-lista-drag]')) return;
          const filterBtn = event.target.closest('[data-lista-filter]');
          if (filterBtn) {
              this.stores.listaCompras.set({ filter: filterBtn.dataset.listaFilter || 'todos' });
              window.SuperAppListPager?.resetListPage('lc-pendentes', 'lc-marcados');
              this.rerenderListaCompras(el);
              return;
          }
          const edit = event.target.closest('[data-lista-edit]');
          if (edit) { this.openListaAddModal(el, edit.dataset.id); return; }
          const del = event.target.closest('[data-lista-delete]');
          if (del) {
              this.submitListaItemDelete(del.dataset.id, el);
              return;
          }
          const action = event.target.closest('[data-lista-action]')?.dataset.listaAction;
          if (action === 'add') this.openListaAddModal(el);
          else if (action === 'agrupar') this.submitListaAgrupar(el);
          else if (action === 'reset') this.submitListaResetChecks(el);
          else if (action === 'delete-all') this.submitListaDeleteAll(el);
          else if (action === 'toggle-done') {
              this.stores.listaCompras.set({ doneOpen: this.stores.listaCompras.state.doneOpen === false });
              this.rerenderListaCompras(el);
          }
      });
  },

  agruparListaComprasRows(rows, categorias) { return groupRows(rows, categorias); },

  async submitListaAgrupar(el) {
      const rows = Array.isArray(this.stores.listaCompras.state.rows) ? this.stores.listaCompras.state.rows : [];
      if (rows.length < 2) return;
      const categorias = Array.isArray(this.stores.listaCompras.state.categorias) && this.stores.listaCompras.state.categorias.length
          ? this.stores.listaCompras.state.categorias
          : this.getListaComprasCategorias();
      const agrupados = this.agruparListaComprasRows(rows, categorias);
      const orderedIds = agrupados.map((row) => row.id);
      const atual = this.sortListaComprasRows(rows).map((row) => String(row.id)).join(',');
      const proxima = orderedIds.map((id) => String(id)).join(',');
      if (atual === proxima) {
          showAppConfirmation('Lista já está agrupada.');
          return;
      }
      if (!(await this.showConfirm(
          'Agrupar itens',
          'Reorganizar a lista agrupando os itens por categoria?',
          { confirmLabel: 'Agrupar' }
      ))) return;
      if (await this.submitListaReorder(orderedIds, el)) {
          showAppConfirmation('Itens agrupados por categoria.');
      }
  },

  bindListaComprasDrag(el) {
      if (el._listaDragBound) return;
      el._listaDragBound = true;
      let drag = null;
      const cleanup = () => {
          if (!drag) return;
          drag.item.classList.remove('is-dragging');
          drag.list.querySelectorAll('.lc-item.is-drop-target').forEach((node) => node.classList.remove('is-drop-target'));
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          drag = null;
      };
      const onMove = (event) => {
          if (!drag) return;
          event.preventDefault();
          const under = document.elementFromPoint(event.clientX, event.clientY);
          const target = under?.closest?.('.lc-item');
          drag.list.querySelectorAll('.lc-item.is-drop-target').forEach((node) => node.classList.remove('is-drop-target'));
          if (!target || target === drag.item || target.parentElement !== drag.list) return;
          target.classList.add('is-drop-target');
          const rect = target.getBoundingClientRect();
          const before = event.clientY < rect.top + rect.height / 2;
          drag.list.insertBefore(drag.item, before ? target : target.nextSibling);
      };
      const onUp = async () => {
          if (!drag) return;
          const list = drag.list;
          const orderedIds = [...list.querySelectorAll('.lc-item[data-id]')].map((node) => node.dataset.id);
          cleanup();
          await this.submitListaReorder(orderedIds, el);
      };
      el.addEventListener('pointerdown', (event) => {
          const handle = event.target.closest('[data-lista-drag]');
          if (!handle || !el.contains(handle)) return;
          const item = handle.closest('.lc-item');
          const list = item?.closest('[data-lista-sortable]');
          if (!item || !list) return;
          event.preventDefault();
          drag = { item, list };
          item.classList.add('is-dragging');
          handle.setPointerCapture?.(event.pointerId);
          window.addEventListener('pointermove', onMove, { passive: false });
          window.addEventListener('pointerup', onUp);
          window.addEventListener('pointercancel', onUp);
      });
  },

  async refreshListaComprasContent(el) {
      if (!el) return this.refreshAppContent('lista_compras');
      await this.flushUndoToast();
      const previousScrollTop = el.scrollTop || 0;
      try {
          const res = await fetch('/api/lista-compras', { cache: 'no-store' });
          const data = await this.readApiJsonOrThrow(res, 'Falha ao carregar lista de compras');
          this.renderListaComprasContent(el, data);
          requestAnimationFrame(() => { el.scrollTop = previousScrollTop; });
      } catch (err) {
          console.error(err);
          await this.showAlert('Lista de compras', err.message || 'Erro ao carregar lista de compras');
      }
  },

  openListaAddModal(el, id = null) {
      const row = id == null ? null : (this.stores.listaCompras.state.rows).find(item => String(item.id) === String(id));
      if (id != null && !row) { void this.showAlert('Lista de compras', 'Este item não está mais na lista. Atualize e tente novamente.'); return; }
      const categorias = Array.isArray(this.stores.listaCompras.state.categorias) && this.stores.listaCompras.state.categorias.length
          ? this.stores.listaCompras.state.categorias
          : this.getListaComprasCategorias();
      document.querySelector('.lc-add-overlay')?.remove();
      const overlay = document.createElement('div');
      overlay.className = 'app-confirm-overlay lc-add-overlay';
      overlay.innerHTML = `
                    <form class="app-confirm-modal lc-add-modal" role="dialog" aria-modal="true" aria-labelledby="lc-add-title" autocomplete="off" novalidate>
                        <h4 id="lc-add-title">${row ? 'Editar item' : 'Novo item'}</h4>
                        <div class="lc-field">
                            <label for="lc-add-nome">Item</label>
                            <input id="lc-add-nome" name="item" type="text" maxlength="120" placeholder="Ex.: Leite integral" enterkeyhint="next" required />
                        </div>
                        <div class="lc-field">
                            <label for="lc-add-qtd">Quantidade</label>
                            <div class="lc-qty">
                                <button type="button" class="lc-qty__btn" data-qty-step="-1" aria-label="Diminuir quantidade"><i class="fas fa-minus" aria-hidden="true"></i></button>
                                <input id="lc-add-qtd" name="quantidade" type="number" inputmode="numeric" min="1" max="999" step="1" value="1" />
                                <button type="button" class="lc-qty__btn" data-qty-step="1" aria-label="Aumentar quantidade"><i class="fas fa-plus" aria-hidden="true"></i></button>
                            </div>
                        </div>
                        <div class="lc-field">
                            <label for="lc-add-categoria">Categoria</label>
                            <select id="lc-add-categoria" name="categoria">
                                <option value="">Sem categoria</option>
                                ${categorias.map((nome) => `<option value="${escapeHtml(nome)}">${escapeHtml(nome)}</option>`).join('')}
                            </select>
                        </div>
                        <p class="lc-field__error" data-lc-add-error hidden>Informe o nome do item.</p>
                        <div class="app-confirm-actions">
                            <button type="button" class="app-confirm-btn cancel" data-lc-add-cancel>Cancelar</button>
                            <button type="submit" class="app-confirm-btn confirm">Salvar</button>
                        </div>
                    </form>
                `;
      const form = overlay.querySelector('form');
      const nome = overlay.querySelector('#lc-add-nome');
      const qtd = overlay.querySelector('#lc-add-qtd');
      const categoria = overlay.querySelector('#lc-add-categoria');
      const error = overlay.querySelector('[data-lc-add-error]');
      nome.value = row?.item || '';
      qtd.value = String(row?.quantidade ?? 1);
      categoria.value = row?.categoria && categorias.includes(row.categoria) ? row.categoria : '';
      const previousFocus = document.activeElement;
      let saving = false;
      const onKey = (e) => {
          if (e.key === 'Escape') close();
          if (e.key !== 'Tab') return;
          const controls = [...form.querySelectorAll('input, select, button')].filter(control => !control.disabled);
          if (!controls.length) { e.preventDefault(); return; }
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      };
      const close = () => {
          if (saving) return;
          document.removeEventListener('keydown', onKey);
          overlay.remove();
          if (previousFocus?.isConnected) previousFocus.focus();
      };
      overlay.querySelector('[data-lc-add-cancel]').onclick = close;
      overlay.onclick = (e) => { if (e.target === overlay) close(); };
      overlay.querySelectorAll('[data-qty-step]').forEach((btn) => {
          btn.onclick = () => {
              const next = (parseInt(qtd.value, 10) || 1) + Number(btn.dataset.qtyStep);
              qtd.value = String(Math.min(999, Math.max(1, next)));
          };
      });
      nome.addEventListener('input', () => { error.hidden = true; });
      qtd.addEventListener('input', () => { error.hidden = true; });
      form.addEventListener('submit', async (e) => {
          e.preventDefault();
          if (saving) return;
          const item = nome.value.trim();
          if (!item || item.length > 120) {
              error.textContent = 'Informe um nome de até 120 caracteres.';
              error.hidden = false;
              nome.focus();
              return;
          }
          const quantidade = Number(qtd.value);
          if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 999) {
              error.textContent = 'Informe uma quantidade inteira entre 1 e 999.'; error.hidden = false; qtd.focus(); return;
          }
          const categoriaValue = categoria.value || null;
          const submitBtn = form.querySelector('[type="submit"]');
          saving = true;
          const controls = [...form.querySelectorAll('input, select, button')];
          controls.forEach(control => { control.disabled = true; });
          submitBtn.textContent = 'Salvando…';
          let ok;
          try {
              ok = row
                  ? await this.submitListaEditItem(row.id, item, quantidade, el, categoriaValue)
                  : await this.submitListaAddItem(item, quantidade, el, categoriaValue);
          }
          finally { saving = false; controls.forEach(control => { control.disabled = false; }); submitBtn.textContent = 'Salvar'; }
          if (ok) close();
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(overlay);
      nome.focus();
  },

  async submitListaAddItem(item, quantidade, el, categoria = null) {
      try {
          const res = await fetch('/api/lista-compras', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item, quantidade, categoria }) });
          if (!res.ok) throw new Error(await this.readApiErrorMessage(res, 'Erro ao adicionar item'));
          const created = await res.json().catch(() => null);
          if (created?.id != null && Array.isArray(this.stores.listaCompras.state.rows)) {
              this.stores.listaCompras.set({ rows: [...this.stores.listaCompras.state.rows, created] });
              this.rerenderListaCompras(el);
          } else {
              await this.refreshListaComprasContent(el);
          }
          showAppConfirmation('Item adicionado.');
          return true;
      } catch (e) {
          await this.showAlert('Lista de compras', e.message || 'Erro ao adicionar item');
          return false;
      }
  },

  async submitListaEditItem(id, item, quantidade, el, categoria = null) {
      try {
          const res = await fetch('/api/lista-compras', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, item, quantidade, categoria }) });
          if (!res.ok) throw new Error(await this.readApiErrorMessage(res, 'Erro ao editar item'));
          const updated = await res.json();
          const row = (this.stores.listaCompras.state.rows).find(entry => String(entry.id) === String(id));
          if (row && String(updated?.id) === String(id)) {
              Object.assign(row, updated);
              this.rerenderListaCompras(el);
          } else await this.refreshListaComprasContent(el);
          showAppConfirmation('Item atualizado.');
          return true;
      } catch (error) {
          await this.showAlert('Lista de compras', error.message || 'Erro ao editar item');
          return false;
      }
  },

  async submitListaReorder(orderedIds, el) {
      if (!Array.isArray(orderedIds) || orderedIds.length < 2) return false;
      const previous = (this.stores.listaCompras.state.rows).map((row) => ({ ...row }));
      const byId = new Map((this.stores.listaCompras.state.rows).map((row) => [String(row.id), row]));
      const moved = orderedIds.map((id) => byId.get(String(id))).filter(Boolean);
      const slots = moved.map((row) => Number(row.posicao)).filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
      while (slots.length < moved.length) slots.push((slots[slots.length - 1] || 0) + 1);
      moved.forEach((row, index) => { row.posicao = slots[index]; });
      this.rerenderListaCompras(el);
      try {
          const res = await fetch('/api/lista-compras', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ reorder: orderedIds.map((id) => ({ id })) }),
          });
          if (!res.ok) throw new Error(await this.readApiErrorMessage(res, 'Erro ao reordenar'));
          const data = await res.json().catch(() => null);
          if (Array.isArray(data?.rows)) this.stores.listaCompras.set({ rows: data.rows });
          this.rerenderListaCompras(el);
          return true;
      } catch (error) {
          this.stores.listaCompras.set({ rows: previous });
          this.rerenderListaCompras(el);
          await this.showAlert('Lista de compras', error.message || 'Erro ao reordenar');
          return false;
      }
  },

  async submitListaRenameItem(input, el) {
      const id = input.dataset.id;
      const row = (this.stores.listaCompras.state.rows).find((r) => String(r.id) === String(id));
      const original = String(row?.item || '');
      const item = String(input.value || '').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
      if (!item || item === original) {
          input.value = original;
          return;
      }
      try {
          const res = await fetch('/api/lista-compras', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, item }) });
          if (!res.ok) throw new Error(await this.readApiErrorMessage(res, 'Erro ao renomear item'));
          if (row) row.item = item;
          input.value = item;
          showAppConfirmation('Item atualizado.');
      } catch (e) {
          await this.showAlert('Lista de compras', e.message || 'Erro ao renomear item');
          input.value = original;
      }
  },

  async submitListaSetComprado(id, comprado, el) {
      const row = (this.stores.listaCompras.state.rows).find((r) => String(r.id) === String(id));
      const previous = row ? row.comprado : null;
      if (row) {
          row.comprado = Boolean(comprado);
          this.rerenderListaCompras(el, id);
      }
      try {
          const res = await fetch('/api/lista-compras', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, comprado }) });
          if (!res.ok) throw new Error(await this.readApiErrorMessage(res, 'Erro'));
          showAppConfirmation(comprado ? 'Item marcado.' : 'Item desmarcado.');
          if (comprado && row) {
              this.showUndoToast(`"${row.item || 'Item'}" marcado`, {
                  onUndo: () => this.submitListaSetComprado(id, false, el),
              });
          }
      } catch (e) {
          await this.showAlert('Lista de compras', e.message || 'Erro ao atualizar item');
          if (row) {
              row.comprado = previous;
              this.rerenderListaCompras(el, id);
          } else {
              await this.refreshListaComprasContent(el);
          }
      }
  },

  submitListaItemDelete(id, el) {
      const rows = Array.isArray(this.stores.listaCompras.state.rows) ? this.stores.listaCompras.state.rows : [];
      const removed = rows.find((r) => String(r.id) === String(id));
      if (!removed) return;
      this.stores.listaCompras.set({ rows: rows.filter((r) => r !== removed) });
      this.rerenderListaCompras(el);
      this.showUndoToast(`"${removed.item || 'Item'}" excluído`, {
          onUndo: () => {
              this.stores.listaCompras.set({ rows: [...(this.stores.listaCompras.state.rows), removed] });
              this.rerenderListaCompras(el);
          },
          onExpire: () => this.commitListaItemDelete(removed, el),
      });
  },

  async commitListaItemDelete(removed, el) {
      try {
          const res = await fetch('/api/lista-compras', { method: 'DELETE', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: removed.id }) });
          if (!res.ok) throw new Error(await this.readApiErrorMessage(res, 'Erro ao excluir item'));
          showAppConfirmation('Item excluído.');
      } catch (e) {
          await this.showAlert('Lista de compras', e.message || 'Erro ao excluir item');
          if (el?.isConnected) {
              this.stores.listaCompras.set({ rows: [...(this.stores.listaCompras.state.rows), removed] });
              this.rerenderListaCompras(el);
          }
      }
  },

  async submitListaResetChecks(el) {
      await this.flushUndoToast();
      if (!(await this.showConfirm('Desmarcar tudo', 'Desmarcar todos os itens da lista?', { confirmLabel: 'Desmarcar' }))) return;
      try {
          const res = await fetch('/api/lista-compras', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reset_checks: true }) });
          if (!res.ok) throw new Error(await this.readApiErrorMessage(res, 'Erro'));
          await this.refreshListaComprasContent(el);
          showAppConfirmation('Lista atualizada.');
      } catch (e) { await this.showAlert('Lista de compras', e.message || 'Erro ao desmarcar itens'); }
  },

  async submitListaDeleteAll(el) {
      await this.flushUndoToast();
      if (!(await this.showConfirm('Apagar todos', 'Apagar TODOS os itens da lista? Não é possível desfazer.', { confirmLabel: 'Apagar todos' }))) return;
      try {
          const res = await fetch('/api/lista-compras', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ delete_all: true }) });
          if (!res.ok) throw new Error(await this.readApiErrorMessage(res, 'Erro'));
          await this.refreshListaComprasContent(el);
          showAppConfirmation('Lista atualizada.');
      } catch (e) { await this.showAlert('Lista de compras', e.message || 'Erro ao apagar itens'); }
  },
};
