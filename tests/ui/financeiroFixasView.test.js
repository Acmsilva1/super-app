// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  fixaSide, fixaStatusOptimisticPatch, fixaStatusServerPatch, fixasSummary, isPago, renderFixaRow, renderFixasList, splitFixas,
} from '../../features/financeiro/fixasView.js';
import { patchFixaRowInDom } from '../../features/financeiro/fixasPatch.js';
import { escapeHtml } from '../../features/app/shared.js';

const money = (value) => `R$ ${Number(value || 0).toFixed(2)}`;
const deps = {
  escapeHtml,
  money,
  parsePendenciaMesDescricao: (descricao) => {
    const match = String(descricao || '').match(/^(.*) \(pendência de (\w+)\)$/);
    return match ? { isPendencia: true, titulo: match[1], mesNome: match[2] } : { isPendencia: false };
  },
};

const fixas = () => [
  { id: 1, descricao: 'Aluguel', valor: 1500, status: 'pendente', created_at: '2026-11-01T10:00:00Z', conta_fixa: true },
  { id: 2, descricao: 'Internet', valor: 120, status: 'pago', created_at: '2026-11-02T10:00:00Z' },
  { id: 3, descricao: 'Escola <b>', valor: 800, status: 'pendente', created_at: '2026-11-03T10:00:00Z', parcela_atual: 2, parcela_total: 10 },
  { id: 4, descricao: 'Luz', valor: 200, status: 'pendente', created_at: '2026-11-04T10:00:00Z' },
];

/** Monta a tela de fixas apenas com as funções puras. */
function screen(rows) {
  const { pendentes, pagas } = splitFixas(rows);
  const summary = fixasSummary(rows, money);
  const root = document.createElement('div');
  root.innerHTML = `
    <button id="fin-fixas-tab-pendentes">Pendentes <span class="list-split__count">${summary.pendentesCount}</span></button>
    <button id="fin-fixas-tab-pagas">Pagas <span class="list-split__count">${summary.pagasCount}</span></button>
    <section id="fin-fixas-panel-pendentes"><p class="fin-section-label">Pendentes · ${summary.pendentesCount}</p>
      <ul data-paginate="fin-fixas-pendentes">${renderFixasList(pendentes, 'pendentes', deps)}</ul></section>
    <section id="fin-fixas-panel-pagas"><p class="fin-section-label">Pagas · ${summary.pagasCount}</p>
      <ul data-paginate="fin-fixas-pagas">${renderFixasList(pagas, 'pagas', deps)}</ul></section>
    <div class="fin-footer__tags"><span class="fin-tag fin-tag--pos">${summary.pagoLabel}</span><span class="fin-tag fin-tag--neg">${summary.pendenteLabel}</span></div>`;
  return root;
}

const toggled = (rows, id, patch) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
const strip = (html) => html.replace(/>\s+</g, '><').trim();

describe('fixasView (funções puras)', () => {
  it('separa pendentes e pagas, ordena por data desc e soma os totais', () => {
    const split = splitFixas(fixas());
    expect(split.pendentes.map((row) => row.id)).toEqual([4, 3, 1]);
    expect(split.pagas.map((row) => row.id)).toEqual([2]);
    expect(split.totalPendente).toBe(2500);
    expect(split.totalPago).toBe(120);
    expect(splitFixas(null)).toMatchObject({ pendentes: [], pagas: [], totalPago: 0 });
  });

  it('desempata pela data de lançamento e pelo valor', () => {
    const rows = [
      { id: 1, valor: 10, created_at: '2026-11-01' },
      { id: 2, valor: 50, created_at: '2026-11-01' },
      { id: 3, valor: 5, data_lancamento: '2026-11-02' },
    ];
    expect(splitFixas(rows).pendentes.map((row) => row.id)).toEqual([3, 2, 1]);
  });

  it('isPago e fixaSide usam só o status', () => {
    expect(isPago({ status: 'PAGO' })).toBe(true);
    expect(isPago({})).toBe(false);
    expect(fixaSide({ status: 'pago', pendente_mes: true })).toBe('pagas');
  });

  it('renderiza a linha com classes de status, botão de alternar e valor', () => {
    const html = renderFixaRow(fixas()[1], deps);
    expect(html).toContain('class="fin-entry is-status-paid"');
    expect(html).toContain('data-finance-row-id="2"');
    expect(html).toContain('class="fin-status is-paid" data-action="financeiro-toggle-status" data-id="2" data-status-atual="pago"');
    expect(html).toContain('>Pago</button>');
    expect(html).toContain('R$ 120.00');
    const pendente = renderFixaRow(fixas()[0], deps);
    expect(pendente).toContain('is-status-pending');
    expect(pendente).toContain('>Conta fixa<');
  });

  it('escapa o texto, mostra parcelas e o marcador de pendência do mês', () => {
    const html = renderFixaRow(fixas()[2], deps);
    expect(html).toContain('Escola &lt;b&gt;');
    expect(html).not.toContain('Escola <b>');
    expect(html).toContain('Parcela 2 de 10');
    const mes = renderFixaRow({ id: 5, descricao: 'Gás', valor: 1, status: 'pago', pendente_mes: true }, deps);
    expect(mes).toContain('Pendente no mês');
    expect(mes).toContain('data-status-atual="pendente"');
    expect(mes).toContain('is-status-pending');
    const origem = renderFixaRow({ id: 6, descricao: 'Água (pendência de Outubro)', valor: 1, status: 'pendente' }, deps);
    expect(origem).toContain('Pendência de Outubro');
  });

  it('mostra o aviso de lista vazia', () => {
    expect(renderFixasList([], 'pagas', deps)).toBe('<li class="fin-empty">Nenhuma despesa paga.</li>');
    expect(renderFixasList([], 'pendentes', deps)).toContain('Nenhuma despesa pendente.');
  });
});

describe('patchFixaRowInDom (atualização parcial do toggle Pago)', () => {
  it('move só a linha alterada e deixa as outras com o mesmo elemento', () => {
    const root = screen(fixas());
    const untouched = root.querySelector('[data-finance-row-id="3"]');
    const next = toggled(fixas(), 4, { status: 'pago' });
    expect(patchFixaRowInDom(root, next, 4, deps)).toBe(true);
    expect(root.querySelector('[data-finance-row-id="3"]')).toBe(untouched);
    expect(root.querySelector('ul[data-paginate="fin-fixas-pagas"] [data-finance-row-id="4"]')).not.toBeNull();
    expect(root.querySelector('ul[data-paginate="fin-fixas-pendentes"] [data-finance-row-id="4"]')).toBeNull();
  });

  it('gera o mesmo resultado de renderizar a tela inteira de novo', () => {
    const cases = [
      [toggled(fixas(), 4, { status: 'pago' }), [4]],
      [toggled(fixas(), 2, { status: 'pendente' }), [2]],
      [toggled(fixas(), 1, { pendente_mes: true, status: 'pendente' }), [1]],
      [toggled(toggled(fixas(), 1, { status: 'pago' }), 3, { status: 'pago' }), [1, 3]],
    ];
    for (const [next, ids] of cases) {
      const root = screen(fixas());
      // Cada alteração é aplicada em sequência, como acontece com toques sucessivos.
      let current = fixas();
      for (const id of ids) {
        current = current.map((row) => (row.id === id ? next.find((item) => item.id === id) : row));
        expect(patchFixaRowInDom(root, current, id, deps)).toBe(true);
      }
      expect(strip(root.innerHTML)).toBe(strip(screen(next).innerHTML));
    }
  });

  it('troca o aviso de vazio quando a lista esvazia e quando volta a ter linha', () => {
    const only = [{ id: 1, descricao: 'Aluguel', valor: 100, status: 'pendente', created_at: '2026-11-01' }];
    const root = screen(only);
    const paid = toggled(only, 1, { status: 'pago' });
    expect(patchFixaRowInDom(root, paid, 1, deps)).toBe(true);
    expect(root.querySelector('ul[data-paginate="fin-fixas-pendentes"]').innerHTML).toBe('<li class="fin-empty">Nenhuma despesa pendente.</li>');
    expect(root.querySelector('#fin-fixas-tab-pagas .list-split__count').textContent).toBe('1');
    expect(patchFixaRowInDom(root, only, 1, deps)).toBe(true);
    expect(root.querySelector('ul[data-paginate="fin-fixas-pagas"]').innerHTML).toBe('<li class="fin-empty">Nenhuma despesa paga.</li>');
    expect(strip(root.innerHTML)).toBe(strip(screen(only).innerHTML));
  });

  it('atualiza abas, rótulos e totais do rodapé', () => {
    const root = screen(fixas());
    patchFixaRowInDom(root, toggled(fixas(), 1, { status: 'pago' }), 1, deps);
    expect(root.querySelector('#fin-fixas-tab-pendentes .list-split__count').textContent).toBe('2');
    expect(root.querySelector('#fin-fixas-tab-pagas .list-split__count').textContent).toBe('2');
    expect(root.querySelector('#fin-fixas-panel-pendentes .fin-section-label').textContent).toBe('Pendentes · 2');
    expect(root.querySelector('#fin-fixas-panel-pagas .fin-section-label').textContent).toBe('Pagas · 2');
    expect(root.querySelector('.fin-tag--pos').textContent).toBe('Pago R$ 1620.00');
    expect(root.querySelector('.fin-tag--neg').textContent).toBe('Pendente R$ 1000.00');
  });

  it('devolve false, sem mexer em nada, quando a tela não é a de fixas ou a linha não existe', () => {
    const empty = document.createElement('div');
    empty.innerHTML = '<p>Outra tela</p>';
    expect(patchFixaRowInDom(empty, fixas(), 1, deps)).toBe(false);
    expect(empty.innerHTML).toBe('<p>Outra tela</p>');
    const root = screen(fixas());
    const before = root.innerHTML;
    expect(patchFixaRowInDom(root, fixas(), 99, deps)).toBe(false);
    expect(patchFixaRowInDom(root, null, 1, deps)).toBe(false);
    expect(root.innerHTML).toBe(before);
  });
});

describe('fixaStatusOptimisticPatch / fixaStatusServerPatch', () => {
  it('pagar guarda a pendência e desmarcar devolve (com a coluna)', () => {
    const base = { id: 1, status: 'pendente', pendente_mes: true, pendente_mes_anterior: null };
    const pagar = fixaStatusOptimisticPatch(base, 'pago');
    expect(pagar).toEqual({ status: 'pago', pendente_mes: false, pendente_mes_anterior: true });
    const pago = { ...base, ...pagar };
    expect(fixaStatusOptimisticPatch(pago, 'pendente')).toEqual({ status: 'pendente', pendente_mes: true, pendente_mes_anterior: null });
  });

  it('sem pendência anterior volta sem pendência', () => {
    const base = { id: 2, status: 'pendente', pendente_mes: false, pendente_mes_anterior: null };
    const pago = { ...base, ...fixaStatusOptimisticPatch(base, 'pago') };
    expect(fixaStatusOptimisticPatch(pago, 'pendente')).toEqual({ status: 'pendente', pendente_mes: false, pendente_mes_anterior: null });
  });

  it('linha sem a coluna mantém o comportamento antigo', () => {
    expect(fixaStatusOptimisticPatch({ status: 'pendente', pendente_mes: true }, 'pago')).toEqual({ status: 'pago', pendente_mes: false });
    expect(fixaStatusOptimisticPatch({ status: 'pago', pendente_mes: false }, 'pendente')).toEqual({ status: 'pendente' });
  });

  it('resposta do servidor só corrige o que divergiu', () => {
    const local = { status: 'pendente', pendente_mes: false };
    expect(fixaStatusServerPatch(local, { status: 'pendente', pendente_mes: true, pendente_mes_anterior: null }))
      .toEqual({ pendente_mes: true, pendente_mes_anterior: null });
    expect(fixaStatusServerPatch({ status: 'pago', pendente_mes: false }, { status: 'pago', pendente_mes: false })).toBeNull();
    expect(fixaStatusServerPatch(local, null)).toBeNull();
  });
});
