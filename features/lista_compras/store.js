/** Store da Lista de compras: itens, categorias, filtro ativo e se a seção "marcados" está aberta. */
import { createStore } from '../app/store.js';

const initialState = () => ({
  rows: [],
  categorias: [],
  filter: 'todos',
  doneOpen: true,
});

export function createListaComprasStore() {
  const store = createStore(initialState());
  return Object.assign(store, {
    /** Volta ao estado de uma janela recém-aberta. */
    reset() {
      store.set(initialState());
    },
  });
}
