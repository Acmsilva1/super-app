-- RLS como segunda linha de defesa para Financeiro e Saúde.
--
-- Contexto: o servidor usa a chave service_role (BYPASSRLS), então estas policies NÃO mudam o
-- comportamento do app; o isolamento principal está no repositório do código
-- (lib/repository/ownedTable.js). Aqui o banco passa a recusar sozinho qualquer acesso direto
-- pela API REST com a chave anon ou com o JWT de um usuário comum fora do próprio dado.
--
-- Regras (espelham o código):
-- - Financeiro: cada usuário só enxerga/grava linhas com user_id = auth.uid() e precisa da
--   permissão do módulo. O admin NÃO é exceção (no app, o Financeiro é isolado também para ele).
-- - Saúde: created_by = auth.uid() com permissão do módulo; o admin mantém a visão master.
--   Dietas sem dono (modelos compartilhados) podem ser lidas por quem tem o módulo.
-- - Catálogo de alimentos e tabela nutricional: leitura para quem tem o módulo, escrita só admin.
-- - Views financeiras rodam com security_invoker (obedecem o RLS das tabelas base).
--
-- Requer migration/20260718_enable_rls_user_permissions.sql (is_app_admin, can_access_app).
-- Não usa FORCE ROW LEVEL SECURITY nas tabelas que ainda não têm, para não afetar funções
-- SECURITY DEFINER existentes. Idempotente: pode rodar mais de uma vez.
-- Desfazer: migration/rollback/20261210_rls_segunda_linha_financeiro_saude.sql

begin;

do $$
begin
  if to_regprocedure('public.is_app_admin()') is null then
    raise exception 'Funcao public.is_app_admin() ausente. Aplique migration/20260718_enable_rls_user_permissions.sql antes.';
  end if;
  if to_regprocedure('public.can_access_app(text)') is null then
    raise exception 'Funcao public.can_access_app(text) ausente. Aplique migration/20260718_enable_rls_user_permissions.sql antes.';
  end if;
end $$;

-- 1) Financeiro: dono por user_id, sem exceção para admin.
do $$
declare
  t text;
  p record;
  finance_tables text[] := array['tb_financas', 'tb_despesas_fixas', 'tb_poupanca', 'tb_poupanca_metas'];
  rule text := '(user_id = (select auth.uid()) and public.can_access_app(''financeiro''))';
begin
  foreach t in array finance_tables loop
    if to_regclass('public.' || t) is null then
      raise notice 'Tabela public.% nao existe, pulando.', t;
      continue;
    end if;
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = t and column_name = 'user_id'
    ) then
      raise exception 'Tabela public.% sem coluna user_id; abortando sem alterar nada.', t;
    end if;

    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);

    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy if exists %I on public.%I', p.policyname, t);
    end loop;

    execute format('create policy %I on public.%I for select to authenticated using %s', t || '_rls2_select_own', t, rule);
    execute format('create policy %I on public.%I for insert to authenticated with check %s', t || '_rls2_insert_own', t, rule);
    execute format('create policy %I on public.%I for update to authenticated using %s with check %s', t || '_rls2_update_own', t, rule, rule);
    execute format('create policy %I on public.%I for delete to authenticated using %s', t || '_rls2_delete_own', t, rule);
  end loop;
end $$;

-- 2) Views financeiras obedecem o RLS das tabelas base.
do $$
declare
  v text;
  finance_views text[] := array[
    'vw_financeiro_resumo_mensal',
    'vw_financeiro_poupanca_resumo',
    'vw_financeiro_categoria_anual',
    'vw_financeiro_categoria_mensal',
    'vw_financeiro_historico_anual',
    'vw_financeiro_compras_mensal',
    'vw_financeiro_ultimos_5_meses'
  ];
begin
  foreach v in array finance_views loop
    if to_regclass('public.' || v) is null then
      continue;
    end if;
    execute format('alter view public.%I set (security_invoker = true)', v);
    execute format('revoke all on public.%I from anon', v);
    execute format('grant select on public.%I to authenticated', v);
  end loop;
end $$;

-- 3) Saúde: dono por created_by; admin com visão master.
do $$
declare
  t text;
  p record;
  saude_tables text[] := array[
    'tb_saude_perfis',
    'tb_saude_perfil_medidas',
    'tb_saude_agua_metas',
    'tb_saude_agua_logs',
    'tb_saude_alertas_agenda',
    'tb_saude_dietas'
  ];
  own_rule text := '(public.can_access_app(''saude'') and (created_by = (select auth.uid()) or public.is_app_admin()))';
  read_rule text;
begin
  foreach t in array saude_tables loop
    if to_regclass('public.' || t) is null then
      raise notice 'Tabela public.% nao existe, pulando.', t;
      continue;
    end if;
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = t and column_name = 'created_by'
    ) then
      raise exception 'Tabela public.% sem coluna created_by; abortando sem alterar nada.', t;
    end if;

    read_rule := case
      when t = 'tb_saude_dietas'
        then '(public.can_access_app(''saude'') and (created_by is null or created_by = (select auth.uid()) or public.is_app_admin()))'
      else own_rule
    end;

    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);

    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy if exists %I on public.%I', p.policyname, t);
    end loop;

    execute format('create policy %I on public.%I for select to authenticated using %s', t || '_rls2_select', t, read_rule);
    execute format('create policy %I on public.%I for insert to authenticated with check %s', t || '_rls2_insert', t, own_rule);
    execute format('create policy %I on public.%I for update to authenticated using %s with check %s', t || '_rls2_update', t, own_rule, own_rule);
    execute format('create policy %I on public.%I for delete to authenticated using %s', t || '_rls2_delete', t, own_rule);
  end loop;
end $$;

-- 4) Catálogo compartilhado da Saúde: leitura com o módulo, escrita só admin.
do $$
declare
  t text;
  p record;
  catalog_tables text[] := array['tb_saude_alimentos', 'tb_saude_tabela_nutricional'];
begin
  foreach t in array catalog_tables loop
    if to_regclass('public.' || t) is null then
      raise notice 'Tabela public.% nao existe, pulando.', t;
      continue;
    end if;

    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);

    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy if exists %I on public.%I', p.policyname, t);
    end loop;

    execute format('create policy %I on public.%I for select to authenticated using (public.can_access_app(''saude''))', t || '_rls2_select', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_app_admin()) with check (public.is_app_admin())', t || '_rls2_admin_write', t);
  end loop;
end $$;

commit;

-- Conferência depois de aplicar (só leitura):
-- select tablename, policyname, cmd from pg_policies
--  where schemaname = 'public' and policyname like '%rls2%' order by tablename, policyname;
-- select relname, relrowsecurity from pg_class
--  where relname in ('tb_financas','tb_despesas_fixas','tb_poupanca','tb_poupanca_metas',
--    'tb_saude_perfis','tb_saude_perfil_medidas','tb_saude_agua_metas','tb_saude_agua_logs',
--    'tb_saude_alertas_agenda','tb_saude_dietas','tb_saude_alimentos','tb_saude_tabela_nutricional');
