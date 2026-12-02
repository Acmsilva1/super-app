import { expect, it } from 'vitest';
import {
  DAILY_WATER_HISTORY_LIMIT,
  formatDailyWaterHistoryDate,
  limitDailyWaterHistory,
  renderDailyWaterHistory,
} from '../../features/saude/service/consumoAguaHistory.js';

function row(data, meta_ml = 4000, realizado_ml = 2000) {
  return { data, meta_ml, realizado_ml };
}

function logs(html) {
  return [...html.matchAll(/<div class="saude-water-log">[\s\S]*?<\/div>/g)].map((match) => match[0]);
}

it('mantém no máximo 10 dias, do mais recente para o mais antigo', () => {
  const history = [
    row('2026-11-01'),
    row('2026-11-20'),
    row('2026-11-05'),
    row('2026-11-27'),
    row('2026-11-03'),
    row('2026-11-15'),
    row('2026-11-08'),
    row('2026-11-25'),
    row('2026-11-12'),
    row('2026-11-18'),
    row('2026-11-10'),
    row('2026-11-22'),
    row('2026-10-30'),
  ];
  const limited = limitDailyWaterHistory(history);
  expect(DAILY_WATER_HISTORY_LIMIT).toBe(10);
  expect(limited).toHaveLength(10);
  expect(limited.map((item) => item.data)).toEqual([
    '2026-11-27',
    '2026-11-25',
    '2026-11-22',
    '2026-11-20',
    '2026-11-18',
    '2026-11-15',
    '2026-11-12',
    '2026-11-10',
    '2026-11-08',
    '2026-11-05',
  ]);
  expect(limited.some((item) => item.data === '2026-11-03' || item.data === '2026-11-01' || item.data === '2026-10-30')).toBe(false);
});

it('ignora entradas inválidas e devolve vazio quando não há histórico', () => {
  expect(limitDailyWaterHistory(null)).toEqual([]);
  expect(limitDailyWaterHistory([null, {}, row(''), row('2026-11-20')])).toEqual([row('2026-11-20')]);
});

it('renderiza só as 10 linhas mais recentes no histórico diário', () => {
  const history = Array.from({ length: 15 }, (_, index) => {
    const day = String(30 - index).padStart(2, '0');
    return row(`2026-11-${day}`, 4000, 1000 + index);
  });
  const html = renderDailyWaterHistory(history);
  const rows = logs(html);
  expect(rows).toHaveLength(10);
  expect(html).toContain('datetime="2026-11-30"');
  expect(html).toContain(formatDailyWaterHistoryDate('2026-11-30'));
  expect(html).toContain('datetime="2026-11-21"');
  expect(html).not.toContain('datetime="2026-11-20"');
  expect(html).not.toContain('datetime="2026-11-16"');
  expect(rows[0]).toContain('datetime="2026-11-30"');
  expect(rows[9]).toContain('datetime="2026-11-21"');
});

it('mostra o estado vazio quando ainda não há dias anteriores', () => {
  const html = renderDailyWaterHistory([]);
  expect(html).toContain('saude-empty');
  expect(html).toContain('O primeiro registro aparecerá aqui após a virada do dia.');
  expect(logs(html)).toHaveLength(0);
});
