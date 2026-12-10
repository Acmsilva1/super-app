/** Tela offline: mostra os últimos dados salvos (somente leitura), sem innerHTML. */
import { buildOfflineSummary, createSnapshotStore } from './offlineData.js';

const money = (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value || 0));
const stamp = (ms) => new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
}).format(new Date(ms)).replace(',', ' às');

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function rowList(rows, label, value) {
  const list = el('ul');
  for (const row of rows) {
    const item = el('li');
    item.append(el('span', label(row)), el('span', value(row)));
    list.append(item);
  }
  return list;
}

export function renderOfflineScreen(root, summary) {
  const lista = root.querySelector('[data-offline-lista]');
  const financeiro = root.querySelector('[data-offline-financeiro]');
  let shown = false;
  if (summary.lista) {
    shown = true;
    lista.replaceChildren(
      el('h2', 'Lista de compras'),
      el('p', `Salva em ${stamp(summary.lista.savedAt)} · ${summary.lista.pendentes.length} pendentes, ${summary.lista.marcados} marcados`, 'offline-meta'),
      rowList(summary.lista.pendentes, (row) => row.item, (row) => (row.quantidade > 1 ? `x${row.quantidade}` : '')),
    );
    lista.hidden = false;
  }
  if (summary.financeiro) {
    shown = true;
    const fin = summary.financeiro;
    const sections = [
      el('h2', `Despesas fixas${fin.mes ? ` · ${fin.mes.slice(5)}/${fin.mes.slice(0, 4)}` : ''}`),
      el('p', `Salvas em ${stamp(fin.savedAt)} · ${fin.pendentes.length} pendentes, ${fin.pagas.length} pagas`, 'offline-meta'),
    ];
    if (fin.pendentes.length) sections.push(el('p', 'Pendentes'), rowList(fin.pendentes, (row) => row.descricao, (row) => money(row.valor)));
    if (fin.pagas.length) sections.push(el('p', 'Pagas'), rowList(fin.pagas, (row) => row.descricao, (row) => money(row.valor)));
    financeiro.replaceChildren(...sections);
    financeiro.hidden = false;
  }
  root.querySelector('[data-offline-empty]').hidden = shown;
  root.querySelector('[data-offline-note]').hidden = !shown;
  return shown;
}

if (typeof document !== 'undefined' && document.body?.classList.contains('offline-page')) {
  try {
    const store = createSnapshotStore({ storage: globalThis.localStorage });
    renderOfflineScreen(document.body, buildOfflineSummary(store.list()));
  } catch { /* sem armazenamento: fica a mensagem simples */ }
}
