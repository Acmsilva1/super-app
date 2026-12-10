/** Store do Financeiro: dados do mês, seções já carregadas e operações em andamento. */
import { createStore } from '../app/store.js';

const initialState = () => ({
  data: null,
  dataMes: null,
  loadedSections: new Set(),
  pendingUpdates: new Set(),
  screenLoading: false,
  loadVersion: 0,
  view: null,
  trendYear: null,
  initialRenderDone: false,
});

export function createFinanceiroStore() {
  const store = createStore(initialState());

  const fixasOf = (data) => data?.tabelas?.despesas_fixas;
  const sameId = (row, id) => String(row?.id) === String(id);

  return Object.assign(store, {
    /** Volta ao estado de uma janela recém-aberta. */
    reset() {
      store.set({ ...initialState(), loadVersion: store.state.loadVersion });
    },
    addLoadedSection(section) {
      if (store.state.loadedSections.has(section)) return;
      store.set({ loadedSections: new Set(store.state.loadedSections).add(section) });
    },
    removeLoadedSection(section) {
      if (!store.state.loadedSections.has(section)) return;
      const next = new Set(store.state.loadedSections);
      next.delete(section);
      store.set({ loadedSections: next });
    },
    /** Troca de mês: descarta dados e seções do mês anterior. */
    resetForMonth(mesAno) {
      store.set({ data: null, loadedSections: new Set(), dataMes: mesAno });
    },
    /** Marca uma operação como em andamento; devolve false se já estava. */
    beginPending(key) {
      const { pendingUpdates } = store.state;
      if (pendingUpdates.has(key)) return false;
      store.set({ pendingUpdates: new Set(pendingUpdates).add(key) });
      return true;
    },
    endPending(key) {
      const next = new Set(store.state.pendingUpdates);
      if (!next.delete(key)) return;
      store.set({ pendingUpdates: next });
    },
    /**
     * Altera uma despesa fixa sem mutar o objeto anterior.
     * Devolve { row, previous } com a linha nova e os campos antigos, ou null.
     */
    patchFixa(id, patch) {
      const rows = fixasOf(store.state.data);
      if (!Array.isArray(rows)) return null;
      const index = rows.findIndex((row) => sameId(row, id));
      if (index < 0) return null;
      const previous = {};
      for (const key of Object.keys(patch)) previous[key] = rows[index][key];
      const row = { ...rows[index], ...patch };
      const nextRows = rows.slice();
      nextRows[index] = row;
      const data = store.state.data;
      store.set({ data: { ...data, tabelas: { ...data.tabelas, despesas_fixas: nextRows } } });
      return { row, previous };
    },
  });
}
