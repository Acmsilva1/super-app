import {expect,it,vi} from 'vitest';
import {clearPrivateClientData} from '../../features/auth/privateClientData.js';
import {HOME_WATER_SNAPSHOT_KEY,readWaterSnapshot,waterEntryForToday,writeWaterSnapshot} from '../../features/saude/homeWaterQuickCache.js';

const storageWith=value=>({getItem:()=>value,setItem:vi.fn()});
const entry={config:{nome:'Água',meta_ml:4000},today:{id:3,data:'2026-12-02',meta_ml:4000,realizado_ml:1200}};

it('leitura ignora cache ausente, corrompido ou sem perfis',()=>{
 for(const raw of [null,'{',' 1','{"profiles":"x"}'])expect(readWaterSnapshot(storageWith(raw))).toEqual({profiles:[],profileId:null,entries:{}});
});

it('descarta entradas inválidas e perfil selecionado que não está na lista',()=>{
 const raw=JSON.stringify({profiles:[{id:1,nome:'André'},{id:'x',nome:'Quebrado'}],profileId:7,entries:{
  1:entry,2:entry,3:{config:{nome:'Água',meta_ml:0},today:entry.today}}});
 expect(readWaterSnapshot(storageWith(raw))).toEqual({profiles:[{id:1,nome:'André'}],profileId:null,entries:{1:entry}});
});

it('grava e relê o mesmo snapshot',()=>{
 let saved;
 writeWaterSnapshot({profiles:[{id:1,nome:'André'}],profileId:1,entries:{1:entry}},{setItem:(key,value)=>{saved=[key,value];}});
 expect(saved[0]).toBe(HOME_WATER_SNAPSHOT_KEY);
 expect(readWaterSnapshot(storageWith(saved[1]))).toEqual({profiles:[{id:1,nome:'André'}],profileId:1,entries:{1:entry}});
});

it('dia anterior vira 0 ml com a mesma meta e o dia atual é mantido',()=>{
 expect(waterEntryForToday(entry,'2026-12-02')).toBe(entry);
 expect(waterEntryForToday(entry,'2026-12-03')).toEqual({config:entry.config,today:{data:'2026-12-03',meta_ml:4000,realizado_ml:0}});
 expect(waterEntryForToday(undefined,'2026-12-03')).toBeNull();
});

it('o snapshot é apagado junto com os dados privados no logout',async()=>{
 const removed=[];
 const store={length:1,key:()=>HOME_WATER_SNAPSHOT_KEY,removeItem:key=>removed.push(key)};
 vi.stubGlobal('localStorage',store);vi.stubGlobal('sessionStorage',{length:0});
 await clearPrivateClientData();
 vi.unstubAllGlobals();
 expect(removed).toEqual([HOME_WATER_SNAPSHOT_KEY]);
});
