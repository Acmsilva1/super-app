import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';

const ANA = '00000000-0000-4000-8000-00000000000a';
const BETO = '00000000-0000-4000-8000-00000000000b';
const ADMIN = '00000000-0000-4000-8000-0000000000ad';
const SEM_MODULO = '00000000-0000-4000-8000-0000000000cc';

const migration = new URL('../../migration/20261210_rls_segunda_linha_financeiro_saude.sql', import.meta.url);
const rollback = new URL('../../migration/rollback/20261210_rls_segunda_linha_financeiro_saude.sql', import.meta.url);

let db;

async function setup() {
  const pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    grant usage on schema auth to authenticated, anon;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table public.app_user_roles(user_id uuid, role text);
    create table public.app_user_permissions(user_id uuid, app_id text, can_access boolean);
    insert into public.app_user_roles values ('${ADMIN}', 'owner');
    insert into public.app_user_permissions values
      ('${ANA}', 'financeiro', true), ('${ANA}', 'saude', true),
      ('${BETO}', 'financeiro', true), ('${BETO}', 'saude', true);
    create function public.is_app_admin() returns boolean language sql stable security definer set search_path = public as $$
      select exists (select 1 from public.app_user_roles r where r.user_id = auth.uid() and r.role in ('owner','admin')) $$;
    create function public.can_access_app(target_app_id text) returns boolean language sql stable security definer set search_path = public as $$
      select public.is_app_admin() or exists (select 1 from public.app_user_permissions p where p.user_id = auth.uid() and p.app_id = target_app_id and p.can_access) $$;

    create table public.tb_financas(id int primary key, user_id uuid not null, descricao text, valor numeric);
    create table public.tb_despesas_fixas(id int primary key, user_id uuid not null, descricao text, valor numeric);
    create table public.tb_poupanca(id int primary key, user_id uuid not null, valor numeric);
    create table public.tb_poupanca_metas(id int primary key, user_id uuid not null, valor_meta numeric);
    create view public.vw_financeiro_resumo_mensal as select user_id, sum(valor) as total from public.tb_financas group by user_id;
    create table public.tb_saude_perfis(id int primary key, created_by uuid, nome text);
    create table public.tb_saude_perfil_medidas(id int primary key, created_by uuid, perfil_id int);
    create table public.tb_saude_agua_metas(id int primary key, created_by uuid, perfil_id int, meta_ml int);
    create table public.tb_saude_agua_logs(id int primary key, created_by uuid, perfil_id int);
    create table public.tb_saude_alertas_agenda(perfil_id int primary key, created_by uuid);
    create table public.tb_saude_dietas(id int primary key, created_by uuid, titulo text);
    create table public.tb_saude_alimentos(id int primary key, nome text);
    create table public.tb_saude_tabela_nutricional(id int primary key, item text);

    -- no Supabase o service_role tem grant em tudo e BYPASSRLS
    grant usage on schema public to service_role;
    grant all on all tables in schema public to service_role;

    -- policy antiga e permissiva que deve ser substituída
    alter table public.tb_financas enable row level security;
    create policy legado_tudo on public.tb_financas for all to authenticated using (true) with check (true);

    insert into public.tb_financas values (1, '${ANA}', 'salario Ana', 5000), (2, '${BETO}', 'mercado Beto', 300);
    insert into public.tb_despesas_fixas values (1, '${ANA}', 'aluguel', 1500);
    insert into public.tb_saude_perfis values (1, '${ANA}', 'Ana'), (2, '${BETO}', 'Beto');
    insert into public.tb_saude_dietas values (1, '${ANA}', 'da Ana'), (2, '${BETO}', 'do Beto'), (3, null, 'modelo');
    insert into public.tb_saude_alimentos values (1, 'arroz');
  `);
  return pg;
}

async function as(userId, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${userId || ''}', false); set role ${userId ? 'authenticated' : 'anon'};`);
  try {
    return (await db.query(sql, params)).rows;
  } finally {
    await db.exec('reset role;');
  }
}

beforeEach(async () => {
  db = await setup();
  await db.exec(await readFile(migration, 'utf8'));
});
afterEach(async () => { await db.close(); });

describe('RLS segunda linha (SQL real em PGlite)', () => {
  it('Financeiro: cada usuário só vê as próprias linhas, inclusive o admin', async () => {
    expect((await as(BETO, 'select descricao from public.tb_financas')).map((r) => r.descricao)).toEqual(['mercado Beto']);
    expect(await as(ADMIN, 'select descricao from public.tb_financas')).toEqual([]);
    expect(await as(SEM_MODULO, 'select descricao from public.tb_financas')).toEqual([]);
  });

  it('Financeiro: não altera, não apaga e não insere em nome de outro', async () => {
    await as(BETO, "update public.tb_financas set descricao = 'x' where id = 1");
    await as(BETO, 'delete from public.tb_financas where id = 1');
    expect((await db.query('select descricao from public.tb_financas where id = 1')).rows[0].descricao).toBe('salario Ana');
    await expect(as(BETO, `insert into public.tb_financas values (3, '${ANA}', 'falso', 1)`)).rejects.toThrow(/row-level security/);
    await expect(as(BETO, `update public.tb_financas set user_id = '${ANA}' where id = 2`)).rejects.toThrow(/row-level security/);
  });

  it('anon não acessa nada', async () => {
    await expect(as(null, 'select * from public.tb_financas')).rejects.toThrow(/permission denied/);
    await expect(as(null, 'select * from public.tb_saude_perfis')).rejects.toThrow(/permission denied/);
  });

  it('view financeira obedece o RLS da tabela base', async () => {
    expect(await as(BETO, 'select total::int from public.vw_financeiro_resumo_mensal')).toEqual([{ total: 300 }]);
  });

  it('Saúde: dono vê o próprio; admin vê tudo; dietas-modelo são compartilhadas', async () => {
    expect((await as(BETO, 'select nome from public.tb_saude_perfis')).map((r) => r.nome)).toEqual(['Beto']);
    expect(await as(ADMIN, 'select nome from public.tb_saude_perfis order by id')).toHaveLength(2);
    expect((await as(BETO, 'select titulo from public.tb_saude_dietas order by id')).map((r) => r.titulo)).toEqual(['do Beto', 'modelo']);
    await as(BETO, 'delete from public.tb_saude_dietas where id in (1, 3)');
    expect((await db.query('select count(*)::int as n from public.tb_saude_dietas')).rows[0].n).toBe(3);
  });

  it('Catálogo: leitura com o módulo, escrita só admin', async () => {
    expect(await as(BETO, 'select nome from public.tb_saude_alimentos')).toEqual([{ nome: 'arroz' }]);
    await expect(as(BETO, "insert into public.tb_saude_alimentos values (2, 'feijao')")).rejects.toThrow(/row-level security/);
    await as(ADMIN, "insert into public.tb_saude_alimentos values (2, 'feijao')");
    expect((await db.query('select count(*)::int as n from public.tb_saude_alimentos')).rows[0].n).toBe(2);
  });

  it('service_role (usado pelo servidor) continua vendo tudo: o app funciona antes e depois', async () => {
    await db.exec('set role service_role;');
    try {
      expect((await db.query('select count(*)::int as n from public.tb_financas')).rows[0].n).toBe(2);
    } finally { await db.exec('reset role;'); }
  });

  it('policy antiga permissiva foi substituída e a migration é idempotente', async () => {
    await db.exec(await readFile(migration, 'utf8'));
    const names = (await db.query("select policyname from pg_policies where tablename = 'tb_financas' order by 1")).rows.map((r) => r.policyname);
    expect(names).not.toContain('legado_tudo');
    expect(names.every((n) => n.includes('rls2'))).toBe(true);
  });

  it('rollback remove as policies rls2 e volta ao formato anterior', async () => {
    await db.exec(await readFile(rollback, 'utf8'));
    const names = (await db.query("select policyname from pg_policies where policyname like '%rls2%'")).rows;
    expect(names).toEqual([]);
    expect((await as(ADMIN, 'select descricao from public.tb_financas')).length).toBe(2);
  });
});
