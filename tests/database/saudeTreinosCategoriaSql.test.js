import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {expect,it} from 'vitest';
import {trainingDraft} from '../../features/treino/localStore.js';
const read=name=>readFileSync(new URL(`../../migration/${name}`,import.meta.url),'utf8');
const schema=read('20261013_create_saude_treinos.sql'),rpc=read('20261013_saude_treinos_api.sql');
const categoria=read('20261202_add_categoria_exercicios_treino.sql'),rollback=read('rollback/20261202_add_categoria_exercicios_treino.sql');
const owner='00000000-0000-4000-8000-000000000001';
async function fixture(...files){
 const db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create function auth.role() returns text language sql as $$ select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),'service_role') $$;
 create function is_app_admin() returns boolean language sql as $$ select false $$;
 create function can_access_app(text) returns boolean language sql as $$ select true $$;
 create function touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now();return new;end $$;
 create table tb_saude_perfis(id bigint primary key,created_by uuid not null,unique(id,created_by));
 insert into auth.users values('${owner}');insert into tb_saude_perfis values(1,'${owner}');`);
 for(const file of files)await db.exec(file);return db;
}
const call=(db,action,payload=null,expected=null)=>db.query('select saude_manage_treinos($1,1,$2,$3::jsonb,$4::timestamptz) result',[owner,action,payload?JSON.stringify(payload):null,expected]).then(r=>r.rows[0].result);
const workout=()=>{
 const row={id:'00000000-0000-4000-8000-000000000010',...trainingDraft('Costas','full_body')};
 row.grupos[0].exercicios=[
  {id:'00000000-0000-4000-8000-000000000021',nome:'Remada',categoria:'costas'},
  {id:'00000000-0000-4000-8000-000000000022',nome:'Rosca'},
  {id:'00000000-0000-4000-8000-000000000023',nome:'Cardio',categoria:'cardio_funcional'},
 ];return row;
};
it('categoria opcional e ordem são gravadas e devolvidas; reordenar persiste',async()=>{
 const db=await fixture(schema,rpc,categoria,categoria);
 try{
  const row=workout(),saved=(await call(db,'save',row)).row;
  const items=saved.grupos[0].exercicios;
  expect(items).toEqual(row.grupos[0].exercicios);expect(items[1]).not.toHaveProperty('categoria');
  const reordered={...row,grupos:[{...row.grupos[0],exercicios:[items[2],items[0],items[1]]}]};
  const after=(await call(db,'save',reordered,saved.updated_at)).row;
  expect(after.grupos[0].exercicios.map(item=>item.nome)).toEqual(['Cardio','Remada','Rosca']);
  expect((await call(db,'list')).rows[0].grupos[0].exercicios.map(item=>item.categoria)).toEqual(['cardio_funcional','costas',undefined]);
  const bad=workout();bad.grupos[0].exercicios[0].categoria='Costas!';
  await expect(call(db,'save',{...bad,id:'00000000-0000-4000-8000-000000000011'})).rejects.toThrow('training_invalid');
 }finally{await db.close();}
},30000);
it('antes da migration o RPC antigo aceita o payload com categoria e ignora o campo (fallback seguro)',async()=>{
 const db=await fixture(schema,rpc);
 try{
  const saved=(await call(db,'save',workout())).row;
  expect(saved.grupos[0].exercicios.map(item=>item.nome)).toEqual(['Remada','Rosca','Cardio']);
  expect(saved.grupos[0].exercicios.every(item=>!('categoria' in item))).toBe(true);
 }finally{await db.close();}
},30000);
it('migration exige as anteriores e o rollback volta ao RPC antigo sem perder ordem',async()=>{
 const empty=new PGlite();
 try{await expect(empty.exec(categoria)).rejects.toThrow();}finally{await empty.close();}
 const db=await fixture(schema,rpc,categoria);
 try{
  await call(db,'save',workout());await db.exec(rollback);
  const rows=(await call(db,'list')).rows;
  expect(rows[0].grupos[0].exercicios.map(item=>item.nome)).toEqual(['Remada','Rosca','Cardio']);
  expect((await db.query("select 1 from information_schema.columns where table_name='tb_saude_treino_exercicios' and column_name='categoria'")).rows).toEqual([]);
 }finally{await db.close();}
},30000);
