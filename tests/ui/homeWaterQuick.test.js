import {afterEach,beforeEach,expect,it,vi} from 'vitest';
vi.mock('../../lib/uiConfirmation.js',()=>({showAppConfirmation:vi.fn()}));
vi.mock('../../features/saude/waterDropVisual.js?v=2026-10-13-water-ml-v1',()=>({
 WATER_DROP_STYLES:'',removeWaterCelebration:vi.fn(),stopWaterDropMotion:vi.fn(),
 refreshWaterVictoryPresentation:vi.fn(),waterIntakePercent:()=>0,
 renderWaterDropHtml:()=>'<div data-water-drop></div>',
}));
import {openHomeWaterQuickModal} from '../../features/saude/homeWaterQuick.js';
import {HOME_WATER_SNAPSHOT_KEY} from '../../features/saude/homeWaterQuickCache.js';
import {waterDateInSaoPaulo} from '../../features/saude/service/consumoAguaLocalService.js';
import {showAppConfirmation} from '../../lib/uiConfirmation.js';

const profile={id:1,nome:'André'};
const response=data=>({ok:true,json:async()=>data});
function deferred(){let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};}
let overlay;let statusNode;
beforeEach(()=>{
 statusNode={textContent:''};
 vi.stubGlobal('__superAppRuntimeMode','remote');
 vi.stubGlobal('localStorage',{getItem:()=>null,setItem(){}});
 vi.stubGlobal('requestAnimationFrame',()=>0);
 vi.stubGlobal('document',{
  querySelector:()=>null,querySelectorAll:()=>[],getElementById:()=>null,
  head:{appendChild(){}},body:{appendChild(node){overlay=node;node.isConnected=true;}},
  createElement(){return {innerHTML:'',dataset:{},querySelectorAll:()=>[],querySelector:selector=>selector==='[data-water-status]'?statusNode:null,
   handlers:{},addEventListener(name,fn){this.handlers[name]=fn;},remove(){this.isConnected=false;}};},
 });
});
afterEach(()=>vi.unstubAllGlobals());

it('mostra gota e sete opções durante as consultas sem exibir o formulário de meta',async()=>{
 const profiles=deferred();const water=deferred();
 vi.stubGlobal('fetch',vi.fn(url=>url.includes('resource=perfis')?profiles.promise:water.promise));
 const opening=openHomeWaterQuickModal();
 const expectLoading=()=>{
  expect(overlay.innerHTML).toContain('Carregando consumo de água');
  expect(overlay.innerHTML).toContain('data-water-drop');
  expect(overlay.innerHTML.match(/data-water-amount=/g)).toHaveLength(7);
  expect(overlay.innerHTML.match(/aria-label="Registrar [^"]+" disabled/g)).toHaveLength(7);
  expect(overlay.innerHTML).not.toContain('Defina uma meta');
  expect(overlay.innerHTML).not.toContain('<form');
 };
 expectLoading();
 profiles.resolve(response({rows:[profile]}));
 await vi.waitFor(()=>expect(fetch).toHaveBeenCalledTimes(2));
 expectLoading();
 water.resolve(response({config:{nome:'Água',meta_ml:2000},today:{meta_ml:2000,realizado_ml:500}}));
 await opening;
 expect(overlay.innerHTML).toContain('500 de 2000 ml hoje');
 expect(overlay.innerHTML).not.toContain('Carregando consumo');
 expect(overlay.innerHTML).not.toMatch(/aria-label="Registrar [^"]+" disabled/);
});

it('perfil sem meta direciona para Saúde sem editar a meta no atalho',async()=>{
 const launchSaude=vi.fn();
 vi.stubGlobal('fetch',async url=>response(url.includes('resource=perfis')?{rows:[profile]}:{config:null,today:null}));
 await openHomeWaterQuickModal({launchSaude});
 expect(overlay.innerHTML).toContain('Configure a meta diária deste perfil em Saúde');
 expect(overlay.innerHTML).not.toContain('<form');
 await overlay.handlers.click({target:{closest:selector=>selector==='.home-water-quick-modal'?{}:selector==='[data-action]'?{dataset:{action:'open-saude'}}:null}});
 expect(launchSaude).toHaveBeenCalledWith({profileId:1,screen:'hub'});
});

it('trocar o perfil não mostra consumo do perfil anterior enquanto consulta o novo',async()=>{
 const pending=deferred();
 vi.stubGlobal('localStorage',{getItem:()=> '1',setItem(){}});
 vi.stubGlobal('fetch',async url=>{
  if(url.includes('resource=perfis'))return response({rows:[profile,{id:2,nome:'Juliana'}]});
  if(url.includes('profile_id=2'))return pending.promise;
  return response({config:{nome:'Água',meta_ml:2000},today:{meta_ml:2000,realizado_ml:500}});
 });
 await openHomeWaterQuickModal();
 const change=overlay.handlers.change({target:{closest:selector=>selector==='[data-home-water-profile]'?{value:'2'}:null}});
 expect(overlay.innerHTML).toContain('Carregando consumo de água');
 expect(overlay.innerHTML).not.toContain('500 de 2000');
 pending.resolve(response({config:{nome:'Água',meta_ml:2000},today:{meta_ml:2000,realizado_ml:100}}));
 await change;
 expect(overlay.innerHTML).toContain('100 de 2000 ml hoje');
});

const today=()=>waterDateInSaoPaulo();
const config={nome:'Água',meta_ml:4000};
function seedSnapshot(store,{data=today(),realizado=1500}={}){
 store.set(HOME_WATER_SNAPSHOT_KEY,JSON.stringify({profiles:[profile,{id:2,nome:'Juliana'}],profileId:1,entries:{1:{config,today:{id:9,data,meta_ml:4000,realizado_ml:realizado}}}}));
 store.set('superapp:home-water-quick:last-profile-id','1');
}
function memoryStorage(){
 const store=new Map();
 vi.stubGlobal('localStorage',{getItem:key=>store.has(key)?store.get(key):null,setItem:(key,value)=>store.set(key,String(value))});
 return store;
}
const clickDose=amount=>overlay.handlers.click({target:{closest:selector=>selector==='.home-water-quick-modal'?{}:selector==='[data-water-amount]'?{dataset:{waterAmount:String(amount)}}:null}});
const snapshotToday=store=>JSON.parse(store.get(HOME_WATER_SNAPSHOT_KEY)).entries[1].today;
const serverWater=realizado=>response({config,today:{data:today(),meta_ml:4000,realizado_ml:realizado}});

it('abre já no registro com o último perfil e os totais em cache enquanto atualiza em segundo plano',async()=>{
 const store=memoryStorage();seedSnapshot(store);
 const profiles=deferred();const water=deferred();
 vi.stubGlobal('fetch',vi.fn(url=>url.includes('resource=perfis')?profiles.promise:water.promise));
 const opening=openHomeWaterQuickModal();
 expect(overlay.innerHTML).toContain('1500 de 4000 ml hoje');
 expect(overlay.innerHTML).toContain('André · Água');
 expect(overlay.innerHTML).not.toContain('Carregando consumo');
 expect(overlay.innerHTML).not.toMatch(/aria-label="Registrar [^"]+" disabled/);
 expect(fetch).toHaveBeenCalledTimes(2);
 profiles.resolve(response({rows:[profile,{id:2,nome:'Juliana'},{id:3,nome:'Nova'}]}));
 water.resolve(serverWater(1800));
 await opening;
 expect(overlay.innerHTML).toContain('1800 de 4000 ml hoje');
 expect(overlay.innerHTML).toContain('Nova');
 expect(snapshotToday(store).realizado_ml).toBe(1800);
});

it('cache de dia anterior abre zerado com a mesma meta e é substituído pelo total do servidor',async()=>{
 const store=memoryStorage();seedSnapshot(store,{data:'2020-01-01',realizado:3900});
 const water=deferred();
 vi.stubGlobal('fetch',vi.fn(url=>url.includes('resource=perfis')?response({rows:[profile]}):water.promise));
 const opening=openHomeWaterQuickModal();
 expect(overlay.innerHTML).toContain('0 de 4000 ml hoje');
 expect(overlay.innerHTML).not.toContain('3900');
 water.resolve(serverWater(300));
 await opening;
 expect(overlay.innerHTML).toContain('300 de 4000 ml hoje');
 expect(snapshotToday(store).data).toBe(today());
});

it('registro feito antes da atualização em segundo plano não é sobrescrito pela resposta antiga',async()=>{
 const store=memoryStorage();seedSnapshot(store);
 const water=deferred();const patch=deferred();
 vi.stubGlobal('crypto',{randomUUID:()=> 'request-0001'});
 vi.stubGlobal('fetch',vi.fn((url,init)=>{
  if(init?.method==='PATCH')return patch.promise;
  return url.includes('resource=perfis')?response({rows:[profile]}):water.promise;
 }));
 const opening=openHomeWaterQuickModal();
 const logging=clickDose(500);
 expect(statusNode.textContent).toBe('2000 de 4000 ml hoje');
 const patchCall=fetch.mock.calls.find(([,init])=>init?.method==='PATCH');
 expect(JSON.parse(patchCall[1].body)).toEqual({profile_id:1,quantidade_ml:500,request_id:'request-0001'});
 water.resolve(serverWater(1500));
 await opening;
 expect(statusNode.textContent).toBe('2000 de 4000 ml hoje');
 expect(overlay.innerHTML).not.toContain('1500 de 4000 ml hoje');
 patch.resolve(response({today:{data:today(),meta_ml:4000,realizado_ml:2000}}));
 await logging;
 expect(statusNode.textContent).toBe('2000 de 4000 ml hoje');
 expect(snapshotToday(store).realizado_ml).toBe(2000);
 expect(showAppConfirmation).toHaveBeenCalledWith('Check-in confirmado: 500 ml registrados.');
});

it('falha ao salvar desfaz o total otimista e não grava o valor no cache',async()=>{
 const store=memoryStorage();seedSnapshot(store);
 vi.stubGlobal('fetch',vi.fn(async(url,init)=>{
  if(init?.method==='PATCH')return {ok:false,json:async()=>({error:'Sem conexão'})};
  return url.includes('resource=perfis')?response({rows:[profile]}):serverWater(1500);
 }));
 const opening=openHomeWaterQuickModal();
 await opening;
 await clickDose(1000);
 expect(overlay.innerHTML).toContain('Sem conexão');
 expect(overlay.innerHTML).toContain('1500 de 4000 ml hoje');
 expect(snapshotToday(store).realizado_ml).toBe(1500);
});

it('sem cache dispara perfis e consumo do último perfil em paralelo',async()=>{
 const store=memoryStorage();store.set('superapp:home-water-quick:last-profile-id','1');
 const profiles=deferred();const water=deferred();
 vi.stubGlobal('fetch',vi.fn(url=>url.includes('resource=perfis')?profiles.promise:water.promise));
 const opening=openHomeWaterQuickModal();
 expect(fetch).toHaveBeenCalledTimes(2);
 expect(overlay.innerHTML).toContain('Carregando consumo de água');
 water.resolve(serverWater(700));
 profiles.resolve(response({rows:[profile]}));
 await opening;
 expect(fetch).toHaveBeenCalledTimes(2);
 expect(overlay.innerHTML).toContain('700 de 4000 ml hoje');
 expect(snapshotToday(store).realizado_ml).toBe(700);
});

it('perfil em cache que deixou de existir volta para a escolha de perfil',async()=>{
 const store=memoryStorage();seedSnapshot(store);
 vi.stubGlobal('fetch',vi.fn(async url=>url.includes('resource=perfis')?response({rows:[{id:5,nome:'Outra'},{id:6,nome:'Mais uma'}]}):serverWater(1500)));
 await openHomeWaterQuickModal();
 expect(overlay.innerHTML).not.toContain('1500 de 4000');
 expect(overlay.innerHTML).toContain('data-home-water-pick');
});

it('trocar para perfil com cache abre instantâneo e atualiza em segundo plano',async()=>{
 const store=memoryStorage();seedSnapshot(store);
 const parsed=JSON.parse(store.get(HOME_WATER_SNAPSHOT_KEY));
 parsed.entries[2]={config,today:{data:today(),meta_ml:4000,realizado_ml:900}};
 store.set(HOME_WATER_SNAPSHOT_KEY,JSON.stringify(parsed));
 const second=deferred();
 vi.stubGlobal('fetch',vi.fn(url=>{
  if(url.includes('resource=perfis'))return response({rows:[profile,{id:2,nome:'Juliana'}]});
  return url.includes('profile_id=2')?second.promise:serverWater(1500);
 }));
 await openHomeWaterQuickModal();
 const change=overlay.handlers.change({target:{closest:selector=>selector==='[data-home-water-profile]'?{value:'2'}:null}});
 await Promise.resolve();
 expect(overlay.innerHTML).toContain('900 de 4000 ml hoje');
 expect(overlay.innerHTML).not.toContain('Carregando consumo');
 second.resolve(serverWater(1100));
 await change;
 await vi.waitFor(()=>expect(overlay.innerHTML).toContain('1100 de 4000 ml hoje'));
});
