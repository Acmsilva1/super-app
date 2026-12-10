-- Desfaz migration/20261210_rls_segunda_linha_financeiro_saude.sql.
-- Remove as policies *_rls2_* e recria as regras anteriores (dono ou admin), no formato de
-- migration/20260718_enable_rls_user_permissions.sql. O RLS continua ligado nas tabelas.

begin;

do $$
declare
  t text;
  p record;
  finance_tables text[] := array['tb_financas', 'tb_despesas_fixas', 'tb_poupanca', 'tb_poupanca_metas'];
  rule text := '(public.is_app_admin() or (public.can_access_app(''financeiro'') and user_id = auth.uid()))';
begin
  foreach t in array finance_tables loop
    if to_regclass('public.' || t) is null then continue; end if;
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t and policyname like '%rls2%' loop
      execute format('drop policy if exists %I on public.%I', p.policyname, t);
    end loop;
    execute format('drop policy if exists %I on public.%I', t || '_select_own_financeiro_or_admin', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_own_financeiro_or_admin', t);
    execute format('drop policy if exists %I on public.%I', t || '_update_own_financeiro_or_admin', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_own_financeiro_or_admin', t);
    execute format('create policy %I on public.%I for select to authenticated using %s', t || '_select_own_financeiro_or_admin', t, rule);
    execute format('create policy %I on public.%I for insert to authenticated with check %s', t || '_insert_own_financeiro_or_admin', t, rule);
    execute format('create policy %I on public.%I for update to authenticated using %s with check %s', t || '_update_own_financeiro_or_admin', t, rule, rule);
    execute format('create policy %I on public.%I for delete to authenticated using %s', t || '_delete_own_financeiro_or_admin', t, rule);
  end loop;
end $$;

do $$
declare
  t text;
  p record;
  saude_tables text[] := array[
    'tb_saude_perfis', 'tb_saude_perfil_medidas', 'tb_saude_agua_metas', 'tb_saude_agua_logs',
    'tb_saude_alertas_agenda', 'tb_saude_dietas', 'tb_saude_alimentos', 'tb_saude_tabela_nutricional'
  ];
  rule text;
begin
  foreach t in array saude_tables loop
    if to_regclass('public.' || t) is null then continue; end if;
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t and policyname like '%rls2%' loop
      execute format('drop policy if exists %I on public.%I', p.policyname, t);
    end loop;
    rule := case
      when t in ('tb_saude_alimentos', 'tb_saude_tabela_nutricional') then '(public.can_access_app(''saude''))'
      else '(public.is_app_admin() or created_by = auth.uid())'
    end;
    execute format('drop policy if exists %I on public.%I', t || '_owner_or_admin', t);
    execute format('create policy %I on public.%I for all to authenticated using %s with check %s', t || '_owner_or_admin', t,
      rule, case when t in ('tb_saude_alimentos', 'tb_saude_tabela_nutricional') then '(public.is_app_admin())' else rule end);
  end loop;
end $$;

commit;
