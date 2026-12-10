/**
 * Store mínimo: estado em um objeto, mudanças por `set` e assinatura por `subscribe`.
 * O estado de cada módulo (Financeiro, Lista de compras) fica aqui, não em
 * propriedades dos elementos do DOM.
 */
export function createStore(initial = {}) {
  let state = { ...initial };
  const listeners = new Set();
  return {
    get state() { return state; },
    getState() { return state; },
    /** Mescla um objeto (ou o retorno de uma função do estado atual) e avisa os assinantes. */
    set(patch) {
      const next = typeof patch === 'function' ? patch(state) : patch;
      if (!next || typeof next !== 'object') return state;
      const previous = state;
      state = { ...state, ...next };
      listeners.forEach((listener) => listener(state, previous));
      return state;
    },
    /** Retorna a função que cancela a assinatura. */
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
