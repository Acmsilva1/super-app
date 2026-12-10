/** Financeiro, colunas usadas pelas consultas do repositório. */


export const DESPESA_FIXA_SERIES_COLUMNS = 'descricao, valor, status, conta_fixa, parcela_atual, parcela_total, serie_id, serie_encerrada_em, created_at';

export const FINANCAS_LIST_COLUMNS = 'id,descricao,valor,tipo,tipo_gasto,metodo_pagamento,categoria,data_lancamento,created_at';

export const FIXAS_LIST_COLUMNS = 'id,descricao,valor,status,pendente_mes,conta_fixa,parcela_atual,parcela_total,serie_id,created_at';

export const POUPANCA_LIST_COLUMNS = 'id,descricao,valor,motivo_resgate,data_lancamento,created_at';
