import { describe, expect, it, vi } from 'vitest';
import { createStore } from '../../features/app/store.js';
import { createFinanceiroStore } from '../../features/financeiro/store.js';
import { createListaComprasStore } from '../../features/lista_compras/store.js';

describe('store genérico', () => {
  it('mescla patches, avisa assinantes e permite cancelar a assinatura', () => {
    const store = createStore({ a: 1, b: 2 });
    const listener = vi.fn();
    const off = store.subscribe(listener);
    store.set({ b: 3 });
    expect(store.state).toEqual({ a: 1, b: 3 });
    expect(listener).toHaveBeenCalledWith({ a: 1, b: 3 }, { a: 1, b: 2 });
    store.set((state) => ({ a: state.a + 1 }));
    expect(store.state.a).toBe(2);
    off();
    store.set({ a: 9 });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('não guarda nada fora do objeto de estado e ignora patch inválido', () => {
    const store = createStore({ a: 1 });
    store.set(null);
    store.set('x');
    expect(store.state).toEqual({ a: 1 });
  });
});

describe('store do Financeiro', () => {
  const dataWith = (rows) => ({ tabelas: { despesas_fixas: rows, receitas: [{ id: 9 }] } });

  it('altera uma fixa sem mutar o objeto anterior e devolve os valores antigos', () => {
    const store = createFinanceiroStore();
    const original = dataWith([{ id: 1, status: 'pendente', pendente_mes: false }, { id: 2, status: 'pago' }]);
    store.set({ data: original });
    const applied = store.patchFixa('1', { status: 'pago', pendente_mes: false });
    expect(applied.previous).toEqual({ status: 'pendente', pendente_mes: false });
    expect(original.tabelas.despesas_fixas[0].status).toBe('pendente');
    expect(store.state.data.tabelas.despesas_fixas[0].status).toBe('pago');
    expect(store.state.data.tabelas.receitas).toBe(original.tabelas.receitas);
    store.patchFixa(1, applied.previous);
    expect(store.state.data.tabelas.despesas_fixas[0]).toEqual({ id: 1, status: 'pendente', pendente_mes: false });
  });

  it('devolve null quando não há dados ou a fixa não existe', () => {
    const store = createFinanceiroStore();
    expect(store.patchFixa(1, { status: 'pago' })).toBeNull();
    store.set({ data: dataWith([{ id: 1 }]) });
    expect(store.patchFixa(2, { status: 'pago' })).toBeNull();
  });

  it('controla operações em andamento sem duplicar', () => {
    const store = createFinanceiroStore();
    expect(store.beginPending('fixa:1')).toBe(true);
    expect(store.beginPending('fixa:1')).toBe(false);
    store.endPending('fixa:1');
    expect(store.beginPending('fixa:1')).toBe(true);
  });

  it('troca de mês descarta dados e seções; reset volta ao estado de janela nova', () => {
    const store = createFinanceiroStore();
    store.set({ data: dataWith([]), initialRenderDone: true, loadVersion: 4 });
    store.addLoadedSection('data');
    expect(store.state.loadedSections.has('data')).toBe(true);
    store.resetForMonth('2026-11');
    expect(store.state).toMatchObject({ data: null, dataMes: '2026-11' });
    expect(store.state.loadedSections.size).toBe(0);
    store.addLoadedSection('poupanca');
    store.removeLoadedSection('poupanca');
    expect(store.state.loadedSections.size).toBe(0);
    store.reset();
    expect(store.state).toMatchObject({ initialRenderDone: false, dataMes: null, loadVersion: 4 });
  });

  it('duas stores não compartilham estado', () => {
    const a = createFinanceiroStore();
    const b = createFinanceiroStore();
    a.addLoadedSection('data');
    expect(b.state.loadedSections.size).toBe(0);
  });
});

describe('store da Lista de compras', () => {
  it('começa com os padrões da tela e volta a eles no reset', () => {
    const store = createListaComprasStore();
    expect(store.state).toEqual({ rows: [], categorias: [], filter: 'todos', doneOpen: true });
    store.set({ rows: [{ id: 1 }], filter: 'Feira', doneOpen: false });
    store.reset();
    expect(store.state).toEqual({ rows: [], categorias: [], filter: 'todos', doneOpen: true });
  });
});
