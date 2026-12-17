// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../lib/uiConfirmation.js', () => ({ showAppConfirmation: vi.fn() }));
import { financeiroMethods } from '../../features/app/financeiro.js';
import { notificationMethods } from '../../features/app/notifications.js';
import { createFinanceiroStore } from '../../features/financeiro/store.js';

const logs = [
  { id: 3, descricao: '13º salário', valor: 9000, motivo_resgate: null, data_lancamento: '2026-12-04', created_at: '2026-12-04T16:51:00.000Z' },
  { id: 2, descricao: 'Resgate', valor: -1500, motivo_resgate: 'contas', data_lancamento: '2026-09-25', created_at: '2026-09-25T10:25:00.000Z' },
  { id: 1, descricao: 'Poupança', valor: 4000, motivo_resgate: null, data_lancamento: '2026-09-01', created_at: '2026-09-01T23:20:00.000Z' },
];

function app() {
  const a = { ...notificationMethods, ...financeiroMethods };
  Object.assign(a, {
    stores: { financeiro: createFinanceiroStore() }, uiState: {},
    getMesAnoAtual: () => '2026-12',
    formatMoneyBr: (v) => 'R$ ' + Number(v || 0).toFixed(2),
    readApiJsonOrThrow: async (r) => r.json(),
    showAlert: vi.fn(async () => {}),
    refreshAppContent: vi.fn(async () => {}),
    loadMoreFinanceiroSection: vi.fn(async () => {}),
    rememberWindowScroll() {}, restoreWindowScroll() {}, rememberAppCheckpoint() {},
  });
  return a;
}
function render(a, hasMore = false) {
  const el = document.createElement('div');
  el.setAttribute('data-finance-screen', 'poupanca');
  document.body.appendChild(el);
  a.renderFinanceiroContent(el, { mes_ano: '2026-12', poupanca: { total: 11500, logs, pagination: { has_more: hasMore, next_offset: 3 } } });
  return el;
}

beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { vi.unstubAllGlobals(); });

describe('histórico da poupança', () => {
  it('mostra descrição do depósito, motivo da retirada e edição em todos os lançamentos', () => {
    const el = render(app());
    const html = el.innerHTML;
    expect(html).toContain('Descrição: 13º salário');
    expect(html).toContain('Motivo: contas');
    expect(html).not.toContain('Descrição: Poupança');
    expect(el.querySelectorAll('[data-action="poupanca-edit"]').length).toBe(3);
    expect(el.querySelectorAll('[data-action="financeiro-delete"]').length).toBe(3);
    expect(html).toContain('data-paginate="fin-poupanca"');
    expect(html).not.toContain('Carregar mais');
  });

  it('carrega o restante sozinho, sem botão de paginação', async () => {
    const a = app();
    const el = render(a, true);
    await Promise.resolve(); await Promise.resolve();
    expect(a.loadMoreFinanceiroSection).toHaveBeenCalledWith(el, 'poupanca');
  });

  it('o modal de edição envia valor e descrição sem mudar a data', async () => {
    const a = app();
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ id: 3 }) }));
    vi.stubGlobal('fetch', fetchMock);
    a.openPoupancaEditModal(document.createElement('div'), logs[0], 11500);
    expect(document.querySelector('#poupanca-edit-valor').value).toBe('9000.00');
    expect(document.querySelector('#poupanca-edit-texto').value).toBe('13º salário');
    document.querySelector('#poupanca-edit-valor').value = '8000';
    document.querySelector('#poupanca-edit-texto').value = 'Sobra do mês';
    await document.querySelector('[data-action="modal-save-poupanca-edit"]').onclick();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/financeiro');
    expect(opts.method).toBe('PATCH');
    expect(JSON.parse(opts.body)).toEqual({ acao: 'editar_poupanca', id: 3, valor: 8000, descricao: 'Sobra do mês' });
    expect(a.refreshAppContent).toHaveBeenCalledWith('financeiro');
  });

  it('retirada pede motivo e bloqueia saldo negativo antes de chamar a API', async () => {
    const a = app();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    a.openPoupancaEditModal(document.createElement('div'), logs[1], 11500);
    expect(document.body.innerHTML).toContain('Editar retirada');
    document.querySelector('#poupanca-edit-texto').value = '';
    await document.querySelector('[data-action="modal-save-poupanca-edit"]').onclick();
    document.querySelector('#poupanca-edit-texto').value = 'contas';
    document.querySelector('#poupanca-edit-valor').value = '13001';
    await document.querySelector('[data-action="modal-save-poupanca-edit"]').onclick();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(a.showAlert).toHaveBeenCalledTimes(2);
  });
});
