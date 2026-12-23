import {createTrainingRepository} from './repository.js';
import {TRAINING_TYPES} from './localStore.js';
import {ensureHomeTrainingStyles} from './ensureStyles.js';
const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');
export const HOME_TRAINING_PROFILE_KEY='superapp:home-training:last-profile';
export const HOME_TRAINING_CHOICE_KEY='superapp:home-training:shortcut-choice';
const workoutKey=profile=>`superapp:home-training:last-workout:${profile}`;
const SHORT_DAYS={'Segunda-feira':'Seg','Terça-feira':'Ter','Quarta-feira':'Qua','Quinta-feira':'Qui','Sexta-feira':'Sex','Sábado':'Sáb','Domingo':'Dom'};
function read(key){try{return localStorage.getItem(key);}catch{return null;}}
function write(key,value){try{localStorage.setItem(key,String(value));}catch{/* preferência opcional */}}
export function readTrainingChoice(){
 try{const value=JSON.parse(read(HOME_TRAINING_CHOICE_KEY)||'null');return value&&value.profileId!=null&&value.workoutId!=null?value:null;}catch{return null;}
}
export function initialTrainingProfile(profiles){
 const checkpoint=globalThis.superApp?.uiState?.checkpoint?.appMeta?.saude||globalThis.superApp?.uiState?.appMeta?.saude;
 for(const id of [readTrainingChoice()?.profileId,read(HOME_TRAINING_PROFILE_KEY),checkpoint?.selectedProfileId]){
  const profile=profiles.find(row=>Number(row.id)===Number(id));if(profile)return profile;
 }
 return profiles[0]||null;
}
function initialGroup(row){
 if(row.tipo==='semanal'){
  const day=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(new Intl.DateTimeFormat('en-US',{weekday:'short',timeZone:'America/Sao_Paulo'}).format(new Date()));
  return row.grupos.find(group=>group.id===`dia-${day}`)||row.grupos[0];
 }
 return row.grupos[0];
}
function tabLabel(row,item){
 if(row.tipo==='semanal')return SHORT_DAYS[item.nome]||item.nome;
 if(row.tipo==='abc')return item.id;
 return item.nome;
}
export async function openHomeTrainingQuick({launchSaude}={}){
 ensureHomeTrainingStyles();
 document.querySelector('[data-home-training-overlay]')?.remove();
 const overlay=document.createElement('div');overlay.dataset.homeTrainingOverlay='';
 overlay.innerHTML=`<section class="home-training-picker" role="dialog" aria-modal="true" aria-labelledby="home-training-title"><header><h3 id="home-training-title"><i class="fas fa-dumbbell" aria-hidden="true"></i> <span>Meu treino</span></h3><div class="home-training-top" data-training-top></div><button type="button" data-training-close aria-label="Fechar">×</button></header><div data-training-picker-body></div></section>`;
 document.body.appendChild(overlay);
 const body=overlay.querySelector('[data-training-picker-body]');
 const top=overlay.querySelector('[data-training-top]');
 const section=overlay.querySelector('.home-training-picker');
 let profiles=[],profile=null,rows=[],selected=null,groupId=null,loading=true,error='',version=0;
 // 'choose' = escolha Perfil + Treino + OK; 'view' = treino compacto com seletor no topo.
 let mode='choose';
 const close=()=>{version++;overlay.remove();};
 const current=()=>rows.find(row=>row.id===selected);
 const manage=()=>typeof launchSaude==='function'&&!loading?'<button type="button" class="home-training-manage" data-training-open-saude>Gerenciar em Saúde</button>':'';
 function paintTop(){
  if(!top)return;
  const row=current();
  if(mode!=='view'||loading||error||!row){top.innerHTML='';if(typeof section?.removeAttribute==='function')section.removeAttribute('data-training-mode');return;}
  if(typeof section?.setAttribute==='function')section.setAttribute('data-training-mode','view');
  top.innerHTML=`<select class="home-training-top-workout" data-home-training-workout aria-label="Treino">${rows.map(item=>`<option value="${escape(item.id)}"${item.id===selected?' selected':''}>${escape(item.nome)}</option>`).join('')}</select><button type="button" class="home-training-profile-chip" data-training-change-choice aria-label="Trocar perfil ou treino (perfil atual: ${escape(profile?.nome)})" title="Trocar perfil ou treino"><i class="fas fa-user" aria-hidden="true"></i><span>${escape(profile?.nome)}</span></button>`;
 }
 function paintChoose(){
  const canConfirm=!loading&&!error&&!!profile&&rows.length>0;
  return `
   ${profiles.length?`<label>Perfil<select data-home-training-profile aria-label="Perfil">${profiles.map(item=>`<option value="${escape(item.id)}"${Number(item.id)===Number(profile?.id)?' selected':''}>${escape(item.nome)}</option>`).join('')}</select></label>`:''}
   ${loading?'<p role="status">Carregando treino…</p>':error?`<p role="alert">${escape(error)}</p><button type="button" data-training-retry>Tentar novamente</button>`:!profile?'<p>Crie um perfil em Saúde para consultar seus treinos.</p>':!rows.length?'<p>Este perfil ainda não tem treinos cadastrados.</p>':`
    <label>Treino<select data-home-training-workout aria-label="Treino">${rows.map(item=>`<option value="${escape(item.id)}"${item.id===selected?' selected':''}>${escape(item.nome)}</option>`).join('')}</select></label>
    <button type="button" class="home-training-ok" data-training-confirm${canConfirm?'':' disabled'}>OK</button>`}
   ${manage()}`;
 }
 function paintView(){
  const row=current(),group=row?.grupos.find(item=>item.id===groupId);
  if(loading)return '<p role="status">Carregando treino…</p>';
  if(error)return `<p role="alert">${escape(error)}</p><button type="button" data-training-retry>Tentar novamente</button>`;
  if(!row)return '<p>Este perfil ainda não tem treinos cadastrados.</p>'+manage();
  return `<div class="home-training-detail">
    ${row.tipo!=='full_body'?`<div class="home-training-tabs" role="group" aria-label="Divisões do treino" style="--home-training-tabs:${row.grupos.length}">${row.grupos.map(item=>`<button type="button" data-home-training-group="${escape(item.id)}" aria-pressed="${item.id===groupId}" aria-label="${escape(row.tipo==='abc'?`${item.id} · ${item.nome}`:item.nome)}" title="${escape(item.nome)}">${escape(tabLabel(row,item))}</button>`).join('')}</div>`:''}
    <p class="home-training-meta">${escape(row.tipo==='full_body'?TRAINING_TYPES[row.tipo]:group?.nome||'Exercícios')} · ${group?.exercicios.length||0} ${(group?.exercicios.length||0)===1?'exercício':'exercícios'}</p>
    ${group?.exercicios.length?`<ol class="home-training-list">${group.exercicios.map((item,index)=>`<li><span class="number" aria-hidden="true">${index+1}</span><span>${escape(item.nome)}</span></li>`).join('')}</ol>`:'<p>Nenhum exercício nesta lista.</p>'}</div>${manage()}`;
 }
 function paint(){
  if(!overlay.isConnected)return;
  paintTop();
  body.innerHTML=mode==='view'?paintView():paintChoose();
 }
 function confirmChoice(){
  if(loading||error||!profile||!current())return;
  write(HOME_TRAINING_CHOICE_KEY,JSON.stringify({profileId:profile.id,workoutId:selected}));
  write(HOME_TRAINING_PROFILE_KEY,profile.id);write(workoutKey(profile.id),selected);
  mode='view';paint();
 }
 async function loadProfile(next,{preferWorkout=null}={}){
  const request=++version;profile=next;rows=[];selected=null;groupId=null;error='';loading=true;paint();
  try{
   const loaded=await createTrainingRepository(next).load();
   if(request!==version||!overlay.isConnected)return false;
   rows=Array.isArray(loaded)?loaded:[];
   const remembered=preferWorkout??read(workoutKey(next.id));
   selected=rows.find(row=>String(row.id)===String(remembered))?.id||rows[0]?.id||null;
   groupId=current()?initialGroup(current())?.id:null;
   return preferWorkout!=null&&rows.some(row=>String(row.id)===String(preferWorkout));
  }catch(cause){if(request===version)error=cause.message||'Não foi possível consultar os treinos.';return false;}
  finally{if(request===version){loading=false;paint();}}
 }
 async function loadProfiles(){
  const request=++version;loading=true;error='';mode='choose';paint();
  try{
   const response=await fetch('/api/saude?resource=perfis',{cache:'no-store'});
   const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||'Não foi possível carregar os perfis.');
   if(request!==version||!overlay.isConnected)return;profiles=Array.isArray(data.rows)?data.rows:[];
   const choice=readTrainingChoice();
   const savedProfile=choice?profiles.find(row=>Number(row.id)===Number(choice.profileId)):null;
   if(savedProfile){
    const valid=await loadProfile(savedProfile,{preferWorkout:choice.workoutId});
    if(valid&&!error){mode='view';paint();}
    return;
   }
   const next=initialTrainingProfile(profiles);
   if(next){await loadProfile(next);return;}
   profile=null;loading=false;paint();
  }catch(cause){if(request===version){error=cause.message;loading=false;paint();}}
 }
 overlay.addEventListener('click',event=>{
  if(event.target===overlay||event.target.closest('[data-training-close]'))return close();
  if(event.target.closest('[data-training-retry]'))return void (profile?loadProfile(profile):loadProfiles());
  if(event.target.closest('[data-training-open-saude]')){const id=profile?.id;close();return launchSaude?.(id?{profileId:Number(id),screen:'treinos'}:null);}
  if(event.target.closest('[data-training-confirm]'))return confirmChoice();
  if(event.target.closest('[data-training-change-choice]')){mode='choose';paint();return;}
  const control=event.target.closest('[data-home-training-group]');
  if(!loading&&current()?.grupos.some(group=>group.id===control?.dataset.homeTrainingGroup)){groupId=control.dataset.homeTrainingGroup;paint();}
 });
 overlay.addEventListener('change',event=>{
  const pick=event.target.closest('[data-home-training-profile]');
  if(pick){const next=profiles.find(row=>Number(row.id)===Number(pick.value));if(next)void loadProfile(next);return;}
  const workout=event.target.closest('[data-home-training-workout]');
  if(!loading&&workout&&rows.some(row=>String(row.id)===String(workout.value))){
   selected=rows.find(row=>String(row.id)===String(workout.value)).id;groupId=initialGroup(current())?.id;
   if(mode==='view'){write(HOME_TRAINING_CHOICE_KEY,JSON.stringify({profileId:profile.id,workoutId:selected}));write(workoutKey(profile.id),selected);}
   paint();
  }
 });
 overlay.addEventListener('keydown',event=>{if(event.key==='Escape')close();});
 overlay.querySelector('[data-training-close]').focus();
 await loadProfiles();
}
