-- Desfaz 20261210_despesas_fixas_pendente_mes_anterior.sql.
begin;

alter table public.tb_despesas_fixas
  drop column if exists pendente_mes_anterior;

commit;
