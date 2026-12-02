export const DAILY_WATER_HISTORY_LIMIT = 10;

function historyDate(row) {
  return String(row?.data ?? row?.data_local ?? '');
}

export function limitDailyWaterHistory(history, limit = DAILY_WATER_HISTORY_LIMIT) {
  const cap = Number.isInteger(limit) && limit >= 0 ? limit : DAILY_WATER_HISTORY_LIMIT;
  return (Array.isArray(history) ? history : [])
    .filter((row) => row && historyDate(row))
    .slice()
    .sort((a, b) => historyDate(b).localeCompare(historyDate(a)))
    .slice(0, cap);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function formatDailyWaterHistoryDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return String(value || '');
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date(`${value}T12:00:00-03:00`));
}

export function renderDailyWaterHistory(history) {
  const rows = limitDailyWaterHistory(history);
  if (!rows.length) {
    return '<div class="saude-empty"><i class="fas fa-clock-rotate-left"></i><p>O primeiro registro aparecerá aqui após a virada do dia.</p></div>';
  }
  return `<div class="saude-table-wrap">${rows.map((row) => `<div class="saude-water-log"><time datetime="${escapeHtml(row.data)}">${escapeHtml(formatDailyWaterHistoryDate(row.data))}</time><span>Meta: <strong>${escapeHtml(row.meta_ml)} ml</strong></span><span>Realizado: <strong>${escapeHtml(row.realizado_ml)} ml</strong></span></div>`).join('')}</div>`;
}
