import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {HOME_TRAINING_PROFILE_KEY,HOME_TRAINING_CHOICE_KEY,openHomeTrainingQuick,initialTrainingProfile} from '../../features/treino/homeTrainingQuick.js';
import {trainingDraft} from '../../features/treino/localStore.js';
let overlay,body,top,section,values,fetch,profiles,workouts;
const response=rows=>({ok:true,json:async()=>({rows})});
beforeEach(()=>{
 values=new Map();vi.stubGlobal('localStorage',{getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)});
 vi.stubGlobal('__superAppRuntimeMode','remote');vi.stubGlobal('superApp',undefined);
 profiles=[{id:1,nome:'Perfil A'},{id:2,nome:'Perfil B'},{id:3,nome:'Perfil C'}];
 workouts={};for(const profile of profiles){const row={id:`treino-${profile.id}`,...trainingDraft(`Treino ${profile.nome}`,'full_body')};row.grupos[0].exercicios=[{id:`ex-${profile.id}`,nome:`Exercício ${profile.nome}`}];workouts[profile.id]=[row];}
 fetch=vi.fn(async url=>response(url.includes('resource=perfis')?profiles:workouts[new URL(url,'https://app.test').searchParams.get('profile_id')]));vi.stubGlobal('fetch',fetch);
 body={innerHTML:''};top={innerHTML:''};section={attrs:{},setAttribute(name,value){this.attrs[name]=value;},removeAttribute(name){delete this.attrs[name];}};
 vi.stubGlobal('document',{
  querySelector:()=>null,body:{appendChild(node){overlay=node;node.isConnected=true;}},
  createElement(){return {dataset:{},innerHTML:'',handlers:{},querySelector:selector=>selector==='[data-training-picker-body]'?body:selector==='[data-training-top]'?top:selector==='.home-training-picker'?section:{focus(){}},remove(){this.isConnected=false;},addEventListener(name,fn){this.handlers[name]=fn;}};},
 });
});
afterEach(()=>vi.unstubAllGlobals());
const target=(hit,node)=>({closest:selector=>hit.includes(selector)?node:null});
function changeProfile(id){overlay.handlers.change({target:target(['[data-home-training-profile]'],{value:String(id)})});}
function changeWorkout(id){overlay.handlers.change({target:target(['[data-home-training-workout]'],{value:String(id)})});}
function click(selector){overlay.handlers.click({target:target([selector],{})});}
const confirm=()=>click('[data-training-confirm]');
const savedChoice=()=>JSON.parse(values.get(HOME_TRAINING_CHOICE_KEY)||'null');

it('abre o treino no próprio painel, sem edição e sem lançar Saúde automaticamente',async()=>{
 profiles=[profiles[0]];const launchSaude=vi.fn();await openHomeTrainingQuick({launchSaude});confirm();
 expect(body.innerHTML).toContain('Exercício Perfil A');expect(overlay.isConnected).toBe(true);expect(launchSaude).not.toHaveBeenCalled();
 expect(body.innerHTML).not.toContain('<form');expect(body.innerHTML).not.toContain('<input');expect(body.innerHTML).not.toContain('Adicionar exercício');
 expect(fetch.mock.calls.every(([,options])=>!options.method||options.method==='GET')).toBe(true);
});
it('primeiro clique no atalho mostra a escolha de Perfil + Treino + OK, sem a lista',async()=>{
 await openHomeTrainingQuick();
 expect(body.innerHTML).toContain('data-home-training-profile');
 expect(body.innerHTML).toContain('data-home-training-workout');
 expect(body.innerHTML).toContain('data-training-confirm');
 expect(body.innerHTML).toContain('>OK<');
 expect(body.innerHTML).not.toContain('home-training-list');
 expect(top.innerHTML).toBe('');
});
it('OK salva a escolha e os próximos cliques abrem direto na visualização compacta',async()=>{
 await openHomeTrainingQuick();changeProfile(2);await vi.waitFor(()=>expect(body.innerHTML).toContain('Treino Perfil B'));
 confirm();
 expect(savedChoice()).toEqual({profileId:2,workoutId:'treino-2'});
 expect(body.innerHTML).toContain('Exercício Perfil B');expect(body.innerHTML).not.toContain('data-training-confirm');
 expect(top.innerHTML).toContain('home-training-top-workout');expect(top.innerHTML).toContain('Treino Perfil B');
 expect(top.innerHTML).toContain('data-training-change-choice');expect(top.innerHTML).toContain('Perfil B');
 expect(section.attrs['data-training-mode']).toBe('view');
 await openHomeTrainingQuick();
 expect(body.innerHTML).toContain('Exercício Perfil B');expect(body.innerHTML).not.toContain('data-training-confirm');
 expect(body.innerHTML).not.toContain('data-home-training-profile');expect(top.innerHTML).toContain('home-training-top-workout');
});
it('troca de treino pelo seletor do topo persiste e o chip reabre a escolha de perfil/treino',async()=>{
 const extra={id:'treino-2b',...trainingDraft('Outro treino B','full_body')};extra.grupos[0].exercicios=[{id:'ex-2b',nome:'Supino B'}];
 workouts[2].push(extra);
 values.set(HOME_TRAINING_CHOICE_KEY,JSON.stringify({profileId:2,workoutId:'treino-2'}));
 await openHomeTrainingQuick();expect(body.innerHTML).toContain('Exercício Perfil B');
 changeWorkout('treino-2b');
 expect(body.innerHTML).toContain('Supino B');expect(savedChoice()).toEqual({profileId:2,workoutId:'treino-2b'});
 click('[data-training-change-choice]');
 expect(body.innerHTML).toContain('data-home-training-profile');expect(body.innerHTML).toContain('data-training-confirm');
 expect(body.innerHTML).toContain('value="2" selected');expect(body.innerHTML).toContain('value="treino-2b" selected');
 expect(top.innerHTML).toBe('');
 changeProfile(3);await vi.waitFor(()=>expect(body.innerHTML).toContain('Treino Perfil C'));
 expect(savedChoice()).toEqual({profileId:2,workoutId:'treino-2b'});
 confirm();expect(savedChoice()).toEqual({profileId:3,workoutId:'treino-3'});expect(body.innerHTML).toContain('Exercício Perfil C');
});
it('preferência salva com perfil removido volta para a escolha',async()=>{
 values.set(HOME_TRAINING_CHOICE_KEY,JSON.stringify({profileId:99,workoutId:'treino-1'}));
 await openHomeTrainingQuick();
 expect(body.innerHTML).toContain('data-training-confirm');expect(body.innerHTML).not.toContain('home-training-list');
});
it('preferência salva com treino removido volta para a escolha',async()=>{
 values.set(HOME_TRAINING_CHOICE_KEY,JSON.stringify({profileId:2,workoutId:'treino-apagado'}));
 await openHomeTrainingQuick();
 expect(body.innerHTML).toContain('data-training-confirm');expect(body.innerHTML).toContain('value="2" selected');
 expect(body.innerHTML).not.toContain('home-training-list');
});
it('preferência salva inválida (JSON quebrado) volta para a escolha',async()=>{
 values.set(HOME_TRAINING_CHOICE_KEY,'{quebrado');
 await openHomeTrainingQuick();expect(body.innerHTML).toContain('data-training-confirm');
});
it('perfil sem treinos mantém o estado vazio sem botão OK',async()=>{
 workouts[1]=[];profiles=[profiles[0]];const launchSaude=vi.fn();await openHomeTrainingQuick({launchSaude});
 expect(body.innerHTML).toContain('ainda não tem treinos');expect(body.innerHTML).not.toContain('data-training-confirm');
 expect(body.innerHTML).toContain('Gerenciar em Saúde');
});
it('semanal usa rótulos curtos dos dias e mantém o dia atual selecionado',async()=>{
 const row={id:'sem',...trainingDraft('Full Body','semanal')};row.grupos.forEach((group,index)=>{group.exercicios=[{id:`d${index}`,nome:`Exercício ${index}`}];});
 workouts[1]=[row];values.set(HOME_TRAINING_CHOICE_KEY,JSON.stringify({profileId:1,workoutId:'sem'}));
 await openHomeTrainingQuick();
 for(const label of ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'])expect(body.innerHTML).toContain(`>${label}</button>`);
 expect(body.innerHTML).not.toContain('>Segunda-feira<');
 const today=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(new Intl.DateTimeFormat('en-US',{weekday:'short',timeZone:'America/Sao_Paulo'}).format(new Date()));
 const index=(today+6)%7;expect(body.innerHTML).toContain(`Exercício ${index}`);
});
it('lembra o perfil válido e permite trocar rapidamente sem misturar exercícios',async()=>{
 values.set(HOME_TRAINING_PROFILE_KEY,'2');await openHomeTrainingQuick();
 expect(body.innerHTML).toContain('value="2" selected');
 changeProfile(99);expect(fetch).toHaveBeenCalledTimes(2);
 changeProfile(1);expect(body.innerHTML).toContain('Carregando treino');
 await vi.waitFor(()=>expect(body.innerHTML).toContain('Treino Perfil A'));confirm();
 expect(body.innerHTML).toContain('Exercício Perfil A');expect(values.get(HOME_TRAINING_PROFILE_KEY)).toBe('1');
});
it('resposta lenta de outro perfil não substitui a seleção mais recente',async()=>{
 await openHomeTrainingQuick();let resolve;
 fetch.mockImplementation(async url=>url.includes('profile_id=2')?new Promise(done=>{resolve=done;}):response(workouts[3]));
 changeProfile(2);changeProfile(3);
 await vi.waitFor(()=>expect(body.innerHTML).toContain('Treino Perfil C'));
 resolve(response(workouts[2]));await Promise.resolve();await Promise.resolve();
 expect(body.innerHTML).not.toContain('Treino Perfil B');confirm();
 expect(body.innerHTML).toContain('Exercício Perfil C');expect(body.innerHTML).not.toContain('Exercício Perfil B');
});
it('perfil lembrado que não pertence à lista atual é ignorado',()=>{
 values.set(HOME_TRAINING_PROFILE_KEY,'99');expect(initialTrainingProfile(profiles).id).toBe(1);
});
it('ABC mostra a divisão selecionada sem campos para renomear',async()=>{
 const row={id:'abc',...trainingDraft('Meu ABC','abc')};row.grupos[0].exercicios=[{id:'a',nome:'Remada'}];row.grupos[1].exercicios=[{id:'b',nome:'Agachamento'}];workouts[1]=[row];
 await openHomeTrainingQuick();confirm();expect(body.innerHTML).toContain('Remada');
 overlay.handlers.click({target:{closest:selector=>selector==='[data-home-training-group]'?{dataset:{homeTrainingGroup:'B'}}:null}});
 expect(body.innerHTML).toContain('Agachamento');expect(body.innerHTML).not.toContain('Remada');expect(body.innerHTML).not.toContain('Salvar nome');
});
it('fechar enquanto carrega cancela a abertura tardia',async()=>{
 let resolve;const pending=new Promise(done=>{resolve=done;});const launchSaude=vi.fn();vi.stubGlobal('fetch',()=>pending);
 const opening=openHomeTrainingQuick({launchSaude});overlay.handlers.keydown({key:'Escape'});resolve(response(profiles));
 await opening;expect(launchSaude).not.toHaveBeenCalled();expect(overlay.isConnected).toBe(false);
});
