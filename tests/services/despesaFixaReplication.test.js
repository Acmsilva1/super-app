import { describe, expect, it } from 'vitest';

import {
  currentMesAnoBrazil,
  canReplicateContaFixaForMes,
  defaultContaFixaUntilMesAno,
  buildReplicationSlotsFromStart,
  buildInsertPayloadFromSlot,
  seriesDefinitionsFromYearRows,
  slotsNeededForMonth,
  rowMatchesReplicationSlot,
  serieEncerradaParaMes,
  selectContaFixaCarryForward,
} from '../../features/financeiro/service/despesaFixaReplication.js';

describe('buildReplicationSlotsFromStart', () => {
  it('conta fixa replica do mês informado até dezembro do mesmo ano por padrão', () => {
    const slots = buildReplicationSlotsFromStart('2024-03', { contaFixa: true });
    expect(slots.map((s) => s.mes_ano)).toEqual([
      '2024-03', '2024-04', '2024-05', '2024-06', '2024-07', '2024-08',
      '2024-09', '2024-10', '2024-11', '2024-12',
    ]);
    expect(slots.every((s) => s.conta_fixa === true)).toBe(true);
  });

  it('conta fixa com untilMesAno cruza o ano sem voltar ao passado', () => {
    const slots = buildReplicationSlotsFromStart('2027-01', {
      contaFixa: true,
      serieId: 's1',
      untilMesAno: defaultContaFixaUntilMesAno('2027-01'),
    });
    expect(slots[0].mes_ano).toBe('2027-01');
    expect(slots[slots.length - 1].mes_ano).toBe('2028-12');
    expect(slots.every((s) => s.serie_id === 's1')).toBe(true);
    expect(defaultContaFixaUntilMesAno('2026-12')).toBe('2027-12');
    expect(currentMesAnoBrazil(new Date('2027-01-01T01:30:00.000Z'))).toBe('2026-12');
    expect(canReplicateContaFixaForMes('2026-11', '2026-12')).toBe(false);
    expect(canReplicateContaFixaForMes('2026-12', '2026-12')).toBe(true);
    expect(canReplicateContaFixaForMes('2027-01', '2026-12')).toBe(true);
  });

  it('parcelas geram sequência contínua sem depender de cópia mês a mês', () => {
    const slots = buildReplicationSlotsFromStart('2024-03', { parcelaAtual: 1, parcelaTotal: 5 });
    expect(slots).toEqual([
      { mes_ano: '2024-03', conta_fixa: false, parcela_atual: 1, parcela_total: 5, serie_id: null },
      { mes_ano: '2024-04', conta_fixa: false, parcela_atual: 2, parcela_total: 5, serie_id: null },
      { mes_ano: '2024-05', conta_fixa: false, parcela_atual: 3, parcela_total: 5, serie_id: null },
      { mes_ano: '2024-06', conta_fixa: false, parcela_atual: 4, parcela_total: 5, serie_id: null },
      { mes_ano: '2024-07', conta_fixa: false, parcela_atual: 5, parcela_total: 5, serie_id: null },
    ]);
  });

  it('parcelas podem cruzar o ano quando necessário', () => {
    const slots = buildReplicationSlotsFromStart('2024-11', { parcelaAtual: 1, parcelaTotal: 3 });
    expect(slots.map((s) => s.mes_ano)).toEqual(['2024-11', '2024-12', '2025-01']);
    expect(slots.map((s) => s.parcela_atual)).toEqual([1, 2, 3]);
  });

  it('lançamento avulso permanece só no mês informado', () => {
    const slots = buildReplicationSlotsFromStart('2024-05', {});
    expect(slots).toEqual([{
      mes_ano: '2024-05',
      conta_fixa: false,
      parcela_atual: null,
      parcela_total: null,
      serie_id: null,
    }]);
  });
});

describe('seriesDefinitionsFromYearRows + slotsNeededForMonth', () => {
  it('materializa parcela correta no mês alvo a partir da série do ano', () => {
    const rows = [
      {
        descricao: 'Notebook',
        valor: 500,
        conta_fixa: false,
        parcela_atual: 1,
        parcela_total: 4,
        created_at: '2024-02-01T12:00:00.000Z',
      },
    ];
    const series = seriesDefinitionsFromYearRows(rows);
    expect(series).toHaveLength(1);
    expect(slotsNeededForMonth(series[0], '2024-05')).toEqual([{
      mes_ano: '2024-05',
      conta_fixa: false,
      parcela_atual: 4,
      parcela_total: 4,
      serie_id: null,
    }]);
  });

  it('conta fixa aparece em qualquer mês restante do ano', () => {
    const rows = [{
      descricao: 'Aluguel',
      valor: 1200,
      conta_fixa: true,
      parcela_atual: null,
      parcela_total: null,
      created_at: '2024-01-01T12:00:00.000Z',
    }];
    const series = seriesDefinitionsFromYearRows(rows);
    expect(slotsNeededForMonth(series[0], '2024-08')).toEqual([{
      mes_ano: '2024-08',
      conta_fixa: true,
      parcela_atual: null,
      parcela_total: null,
      serie_id: null,
    }]);
  });

});

describe('selectContaFixaCarryForward', () => {
  it('materializa contas fixas de dezembro para janeiro do ano seguinte', () => {
    const prev = [{
      descricao: 'Aluguel',
      valor: 1500,
      conta_fixa: true,
      serie_id: 'serie-aluguel',
      serie_encerrada_em: null,
      created_at: '2026-12-05T15:00:00.000Z',
    }];
    const inserted = selectContaFixaCarryForward(prev, [], '2027-01');
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({
      descricao: 'Aluguel',
      valor: 1500,
      status: 'pendente',
      conta_fixa: true,
      serie_id: 'serie-aluguel',
      serie_encerrada_em: null,
    });
    expect(String(inserted[0].created_at).startsWith('2027-01')).toBe(true);
  });

  it('nao ressuscita serie encerrada no mes alvo ou antes', () => {
    const prev = [{
      descricao: 'Net',
      valor: 100,
      conta_fixa: true,
      serie_id: 'serie-net',
      serie_encerrada_em: '2026-11-01',
      created_at: '2026-10-01T12:00:00.000Z',
    }];
    expect(serieEncerradaParaMes(prev[0], '2026-11')).toBe(true);
    expect(selectContaFixaCarryForward(prev, [], '2026-11')).toEqual([]);
    expect(selectContaFixaCarryForward(prev, [], '2027-01')).toEqual([]);
  });

  it('nao duplica se o mes alvo ja tem a serie', () => {
    const prev = [{
      descricao: 'Luz',
      valor: 200,
      conta_fixa: true,
      serie_id: 'serie-luz',
      created_at: '2026-12-01T12:00:00.000Z',
    }];
    const existing = [{
      descricao: 'Luz',
      valor: 200,
      conta_fixa: true,
      serie_id: 'serie-luz',
      created_at: '2027-01-01T12:00:00.000Z',
    }];
    expect(selectContaFixaCarryForward(prev, existing, '2027-01')).toEqual([]);
  });

  it('nao duplica quando o mes alvo ja tem o mesmo nome com outro serie_id', () => {
    const prev = [{
      descricao: 'Internet',
      valor: 79.9,
      conta_fixa: true,
      serie_id: 'serie-out',
      created_at: '2026-10-01T12:00:00.000Z',
    }];
    const existing = [{
      descricao: 'Internet',
      valor: 79.9,
      conta_fixa: true,
      serie_id: 'serie-nov',
      status: 'pago',
      created_at: '2026-11-01T12:00:00.000Z',
    }];
    expect(selectContaFixaCarryForward(prev, existing, '2026-11')).toEqual([]);
  });

  it('ignora parcelas ao carregar contas fixas do mes anterior', () => {
    const prev = [{
      descricao: 'Notebook',
      valor: 500,
      conta_fixa: false,
      parcela_atual: 3,
      parcela_total: 5,
      serie_id: 'serie-note',
      created_at: '2026-12-01T12:00:00.000Z',
    }];
    expect(selectContaFixaCarryForward(prev, [], '2027-01')).toEqual([]);
  });
});

describe('rowMatchesReplicationSlot', () => {
  it('diferencia parcelas pelo número corrente', () => {
    const slot = { mes_ano: '2024-04', conta_fixa: false, parcela_atual: 2, parcela_total: 5 };
    expect(rowMatchesReplicationSlot({
      descricao: 'TV',
      parcela_atual: 2,
      parcela_total: 5,
    }, slot, 'TV')).toBe(true);
    expect(rowMatchesReplicationSlot({
      descricao: 'TV',
      parcela_atual: 1,
      parcela_total: 5,
    }, slot, 'TV')).toBe(false);
  });

  it('separa séries de nomes idênticos quando possuem serie_id diferentes', () => {
    const rows = [
      {
        descricao: 'Internet',
        valor: 100,
        conta_fixa: true,
        serie_id: 'casa-123',
        created_at: '2024-01-01T12:00:00.000Z',
      },
      {
        descricao: 'Internet',
        valor: 250,
        conta_fixa: true,
        serie_id: 'escritorio-456',
        created_at: '2024-01-01T12:00:00.000Z',
      },
    ];
    const series = seriesDefinitionsFromYearRows(rows);
    expect(series).toHaveLength(2);
    expect(series[0].serieId).toBe('casa-123');
    expect(series[1].serieId).toBe('escritorio-456');

    const slotCasa = { mes_ano: '2024-05', conta_fixa: true, serie_id: 'casa-123' };
    expect(rowMatchesReplicationSlot(rows[0], slotCasa, 'Internet')).toBe(true);
    expect(rowMatchesReplicationSlot(rows[1], slotCasa, 'Internet')).toBe(false);
  });
});
