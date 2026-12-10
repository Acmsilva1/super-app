-- Guarda a pendência do mês de uma despesa fixa enquanto ela está marcada como paga,
-- para que desmarcar (voltar a pendente) devolva a marcação anterior.
-- Sem esta coluna o app segue funcionando como antes (desmarcar não restaura a pendência).
begin;

alter table public.tb_despesas_fixas
  add column if not exists pendente_mes_anterior boolean;

comment on column public.tb_despesas_fixas.pendente_mes_anterior is
  'Valor de pendente_mes no momento em que a fixa foi marcada como paga; restaurado ao voltar para pendente e limpo em seguida.';

commit;
