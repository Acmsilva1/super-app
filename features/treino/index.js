import {TRAINING_TYPES,trainingDraft,updateTraining,readTrainings} from './localStore.js';
import {createTrainingRepository,isLocalTrainingStorageMode} from './repository.js';
import {TRAINING_CATEGORIES,trainingCategoryName,normalizeTrainingCategory,moveExercise,lostCategories} from './categories.js';
import {ensureTrainingStyles} from './ensureStyles.js';
import {showAppConfirmation} from '../../lib/uiConfirmation.js';
const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');
const TYPE_ICONS={full_body:'fa-dumbbell',abc:'fa-layer-group',semanal:'fa-calendar-week'};
const DAY_SHORT=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
const exerciseCount=row=>row.grupos.reduce((sum,item)=>sum+item.exercicios.length,0);
const countLabel=(count,singular,plural)=>`${count} ${count===1?singular:plural}`;
const icon=name=>`<i class="fas ${name}" aria-hidden="true"></i>`;
const button=(action,label,extra='')=>{const cls=/class="([^"]*)"/.exec(extra);return `<button type="button" class="saude-btn${cls?' '+cls[1]:''}" data-training-action="${action}" ${extra.replace(/class="[^"]*"/,'')}>${label}</button>`;};
const iconButton=(action,name,label,extra='')=>button(action,icon(name),`aria-label="${escape(label)}" title="${escape(label)}" ${extra}`);
export function mountTrainingPrototype(root,{profile,confirm}){
 ensureTrainingStyles();
 const local=isLocalTrainingStorageMode(),repository=createTrainingRepository(profile);
 let rows=[],selected=null,groupId=null,editor=null,exerciseEditor=null,exerciseDraft=null,exerciseError='',renaming=false,error='',notice='',focusMove=null,returnFocus=null,focusTarget=null,disposed=false,busy=false,loading=!local,loadFailed=false;
 if(local)try{rows=readTrainings(profile);}catch{error='Não foi possível carregar os treinos locais. Verifique o armazenamento do navegador.';loadFailed=true;}
 const workout=()=>rows.find(row=>row.id===selected);
 const group=()=>workout()?.grupos.find(item=>item.id===groupId);
 const categorySelect=selected=>`<label>Categoria (grupo muscular)<select name="categoria" aria-label="Categoria do exercício"><option value="">Sem categoria</option>${TRAINING_CATEGORIES.map(item=>`<option value="${item.id}"${item.id===selected?' selected':''}>${escape(item.nome)}</option>`).join('')}</select></label>`;
 const modalSelector='[data-training-exercise-modal],[data-training-workout-modal]';
 const openModal=()=>typeof document==='undefined'?null:document.querySelector?.(modalSelector);
 const inScope=node=>node&&(root.contains(node)||openModal()?.contains(node));
 const groupLabel=(row,item)=>row.tipo==='abc'?`${item.id} · ${item.nome}`:row.tipo==='semanal'?item.nome:'Lista única';
 const closeExercise=()=>{exerciseEditor=null;exerciseDraft=null;exerciseError='';};
 const exerciseModalHtml=()=>{
  if(!exerciseEditor)return '';
  const row=workout(),current=group();if(!row||!current)return '';
  const editing=exerciseEditor!=='new',item=editing?current.exercicios.find(entry=>entry.id===exerciseEditor):null;
  if(editing&&!item)return '';
  const draft=exerciseDraft||{nome:item?.nome||'',categoria:item?.categoria||''};
  return `<div class="training-modal-backdrop saude-modal-backdrop" data-training-exercise-modal role="presentation"><section class="training-modal saude-diet-modal saude-diet-modal--item" role="dialog" aria-modal="true" aria-labelledby="training-exercise-title" aria-describedby="training-exercise-context"><div class="training-modal-header saude-diet-modal__header"><div class="training-modal-heading"><h3 id="training-exercise-title">${editing?'Editar exercício':'Novo exercício'}</h3><p class="training-modal-context" id="training-exercise-context"><span class="training-modal-chip">${escape(row.nome)}</span><span class="training-modal-chip">${escape(groupLabel(row,current))}</span></p></div>${button('cancel-exercise',icon('fa-xmark'),'aria-label="Fechar"')}</div><form class="training-form" data-training-form="exercise"${editing?' data-training-edit="1"':''} novalidate><label>Nome do exercício<input name="nome" maxlength="120" autocomplete="off" placeholder="Ex.: Supino reto" value="${escape(draft.nome)}" aria-describedby="training-exercise-error"${exerciseError?' aria-invalid="true"':''}></label>${categorySelect(draft.categoria||'')}<p class="training-modal-error" id="training-exercise-error" role="alert"${exerciseError?'':' hidden'}>${escape(exerciseError)}</p><div class="training-actions training-modal-actions"><button class="saude-btn saude-btn--primary" type="submit">${editing?'Salvar alterações':'Salvar exercício'}</button>${editing?'':`<button class="saude-btn" type="submit" data-training-again="1">${icon('fa-plus')} Salvar e adicionar outro</button>`}${button('cancel-exercise','Cancelar')}</div></form></section></div>`;
 };
 const workoutModalHtml=()=>{
  if(!editor)return '';
  return `<div class="training-modal-backdrop saude-modal-backdrop" data-training-workout-modal role="presentation"><section class="training-modal saude-diet-modal saude-diet-modal--item" role="dialog" aria-modal="true" aria-labelledby="training-workout-title"><div class="training-modal-header saude-diet-modal__header"><div class="training-modal-heading"><h3 id="training-workout-title">${editor.id?'Editar treino':'Novo treino'}</h3></div>${button('cancel',icon('fa-xmark'),'aria-label="Fechar"')}</div><form class="training-form" data-training-form="workout"><label>Nome do treino<input name="nome" maxlength="80" required autocomplete="off" value="${escape(editor.nome)}" placeholder="Ex.: Meu treino"></label><label>Organização<select name="tipo" aria-label="Organização">${Object.entries(TRAINING_TYPES).map(([id,label])=>`<option value="${id}"${id===editor.tipo?' selected':''}>${label}</option>`).join('')}</select></label>${editor.id?'<p class="training-note">Ao mudar a organização, os exercícios são mantidos na primeira lista.</p>':''}<div class="training-actions training-modal-actions"><button type="submit" class="saude-btn saude-btn--primary">Salvar treino</button>${button('cancel','Cancelar')}</div></form></section></div>`;
 };
 const placeModals=()=>{
  if(typeof document==='undefined')return;
  document.querySelectorAll?.(modalSelector).forEach(node=>{if(!root.contains(node))node.remove();});
  const modal=root.querySelector?.(modalSelector);
  const host=document.getElementById?.('saude-modal-portal')||document.body;
  if(modal&&host&&host!==root&&!root.contains(host)){
   host.appendChild(modal);
   modal.addEventListener('click',onClick);
   modal.addEventListener('submit',onSubmit);
   modal.addEventListener('keydown',onKey);
   document.body?.classList?.add('saude-modal-open');
  }else document.body?.classList?.toggle('saude-modal-open',Boolean(modal));
  const scope=openModal();
  if(scope){
   const field=scope.querySelector?.('[data-training-form] input[name="nome"]');
   if(field&&document.activeElement!==field){field.focus?.();if(exerciseEditor!=='new')field.select?.();}
  }else if(focusTarget){root.querySelector?.(focusTarget)?.focus?.();focusTarget=null;returnFocus=null;}
  else if(returnFocus){root.querySelector?.(`[data-training-action="edit-exercise"][data-id="${returnFocus}"]`)?.focus?.();returnFocus=null;}
 };

 const commit=async(next,{optimistic=false}={})=>{
  const before=rows;notice='';
  const removed=rows.find(row=>!next.some(item=>item.id===row.id));
  const changed=next.find(row=>JSON.stringify(row)!==JSON.stringify(rows.find(item=>item.id===row.id)));
  if(optimistic)rows=next;
  busy=true;paint();
  try{
   if(removed)await repository.remove(removed);
   if(changed){
    const saved=await repository.save(changed,before.find(item=>item.id===changed.id));
    if(lostCategories(changed,saved))notice='Categoria ainda não habilitada no banco: aplique a migration 20261202_add_categoria_exercicios_treino.sql para guardá-la.';
    next=next.map(row=>row.id===changed.id?saved:row);
   }
   if(disposed)return;rows=next;error='';
  }catch(cause){if(optimistic)rows=before;throw cause;}
  finally{busy=false;}
 };
 const persistWorkout=next=>commit(rows.map(row=>row.id===next.id?next:row));
 const openWorkout=id=>{selected=id;groupId=workout().grupos[0].id;editor=null;closeExercise();renaming=false;};
 // Enquanto um modal está aberto, o "salvando" fica implícito nos botões desabilitados.
 const modalOpen=()=>Boolean(exerciseEditor||editor);
 function paint(){
  if(disposed)return;
  const active=workout(),current=group();
  const cardHtml=row=>`<section class="training-card training-workout">
   <button type="button" class="training-open" data-training-action="open" data-id="${escape(row.id)}" aria-label="Abrir treino ${escape(row.nome)}">
    <div class="training-card-heading"><span class="training-type-icon" aria-hidden="true">${icon(TYPE_ICONS[row.tipo])}</span><span class="training-type-badge">${TRAINING_TYPES[row.tipo]}</span>${icon('fa-arrow-up-right-from-square training-card-arrow')}</div>
    <h3>${escape(row.nome)}</h3><p class="training-card-count">${countLabel(exerciseCount(row),'exercício','exercícios')}</p>
    <div class="training-group-preview">${row.grupos.map(item=>`<span>${escape(row.tipo==='abc'?item.id:row.tipo==='full_body'?'Lista única':item.nome.replace('-feira',''))}<b>${item.exercicios.length}</b></span>`).join('')}</div>
    <span class="training-card-link">Abrir treino ${icon('fa-arrow-right')}</span>
   </button><div class="training-card-footer">${button('edit',`${icon('fa-pen')} Editar`,`data-id="${escape(row.id)}"`)}<button type="button" class="saude-btn training-danger" data-training-action="delete" data-id="${escape(row.id)}">${icon('fa-trash-can')} Excluir</button></div>
  </section>`;
  const tabLabel=(row,item,index)=>row.tipo==='abc'?escape(item.id):escape(DAY_SHORT[index]||item.nome);
  const tabsHtml=row=>row.tipo==='full_body'?'':`<div class="training-tabs" data-training-tabs="${row.tipo}" role="group" aria-label="Divisões do treino">${row.grupos.map((item,index)=>`<button type="button" class="saude-btn" data-training-action="group" data-id="${escape(item.id)}" aria-pressed="${item.id===groupId}" aria-label="${escape(row.tipo==='abc'?`${item.id} · ${item.nome}`:item.nome)}, ${countLabel(item.exercicios.length,'exercício','exercícios')}" title="${escape(item.nome)}"><span class="training-tab-label">${tabLabel(row,item,index)}</span><b class="training-tab-count" aria-hidden="true">${item.exercicios.length}</b></button>`).join('')}</div>`;
  const exerciseHtml=(item,index,total)=>`<li class="training-exercise"><div class="training-exercise-name"><span class="training-exercise-number" aria-hidden="true">${index+1}</span><div class="training-exercise-text"><strong>${escape(item.nome)}</strong>${trainingCategoryName(item.categoria)?`<span class="training-category-pill">${escape(trainingCategoryName(item.categoria))}</span>`:''}</div></div><div class="training-actions training-exercise-actions"><span class="training-move" role="group" aria-label="Mover ${escape(item.nome)}">${iconButton('move-up','fa-arrow-up',`Mover ${item.nome} para cima, posição ${index+1} de ${total}`,`data-id="${escape(item.id)}" ${index===0?'data-boundary="1"':''}`)}${iconButton('move-down','fa-arrow-down',`Mover ${item.nome} para baixo, posição ${index+1} de ${total}`,`data-id="${escape(item.id)}" ${index===total-1?'data-boundary="1"':''}`)}</span>${iconButton('edit-exercise','fa-pen',`Editar ${item.nome}`,`data-id="${escape(item.id)}"`)}<button type="button" class="saude-btn training-danger" data-training-action="delete-exercise" data-id="${escape(item.id)}" aria-label="Excluir ${escape(item.nome)}" title="Excluir ${escape(item.nome)}">${icon('fa-trash-can')}</button></div></li>`;
  const detailHtml=()=>{
   const total=current.exercicios.length;
   return `<div class="training-toolbar">${button('back',`${icon('fa-arrow-left')} Meus treinos`,'class="training-back"')}${rows.length>1?`<label class="training-switch"><span>Trocar treino</span><select data-training-switch aria-label="Trocar treino">${rows.map(row=>`<option value="${escape(row.id)}"${row.id===active.id?' selected':''}>${escape(row.nome)} · ${TRAINING_TYPES[row.tipo]}</option>`).join('')}</select></label>`:''}</div>
   <section class="training-card training-detail"><header class="training-detail-head"><span class="training-type-icon" aria-hidden="true">${icon(TYPE_ICONS[active.tipo])}</span><div class="training-detail-title"><h3>${escape(active.nome)}</h3><p class="training-detail-meta"><span class="training-type-badge">${TRAINING_TYPES[active.tipo]}</span><span>${countLabel(exerciseCount(active),'exercício','exercícios')}</span></p></div><div class="training-detail-tools">${iconButton('edit','fa-pen','Editar treino',`data-id="${escape(active.id)}"`)}<button type="button" class="saude-btn training-danger" data-training-action="delete" data-id="${escape(active.id)}" aria-label="Excluir treino" title="Excluir treino">${icon('fa-trash-can')}</button></div></header>
    ${tabsHtml(active)}
    <div class="training-list-head"><div class="training-list-title"><h3>${escape(active.tipo==='full_body'?'Exercícios':current.nome)}</h3><span class="training-list-count">${countLabel(total,'exercício','exercícios')}</span></div><div class="training-list-tools">${active.tipo==='abc'&&!renaming?button('rename-group',`${icon('fa-pen')} Renomear`,'class="training-quiet"'):''}<button type="button" class="saude-btn training-add" data-training-action="new-exercise">${icon('fa-plus')} Novo exercício</button></div></div>
    ${active.tipo==='abc'&&renaming?`<form class="training-form training-rename" data-training-form="group"><label>Nome do treino ${escape(current.id)}<input name="nome" maxlength="80" required value="${escape(current.nome)}"></label><div class="training-actions"><button type="submit" class="saude-btn">Salvar nome</button>${button('cancel-rename','Cancelar')}</div></form>`:''}
    ${total?`<ol class="training-exercise-list">${current.exercicios.map((item,index)=>exerciseHtml(item,index,total)).join('')}</ol>`:`<div class="training-list-empty">${icon('fa-dumbbell')}<p>Nenhum exercício adicionado nesta lista.</p>${button('new-exercise',`${icon('fa-plus')} Lançar o primeiro exercício`)}</div>`}
   </section>`;
  };
  root.innerHTML=`<div class="training-prototype">
   <p class="training-note training-card">${local?'Modo local · ':''}${escape(profile.nome)}${local?' · salvo neste navegador.':''}</p>
   ${loading?'<p class="training-card" role="status">Carregando treinos…</p>':''}
   ${busy&&!modalOpen()?'<p class="training-card" role="status">Salvando treino…</p>':''}
   ${notice?`<p class="training-note training-card" role="status">${escape(notice)}</p>`:''}
   ${error?`<div class="training-error training-card" role="alert">${escape(error)} ${button('reload','Atualizar treinos')}</div>`:''}
   ${loading||loadFailed?'':active?detailHtml():
    `<section class="training-card training-hero"><div class="training-hero-heading"><span class="training-type-icon" aria-hidden="true">${icon('fa-dumbbell')}</span><div><h3>Meus treinos</h3><p>Organize seus exercícios do seu jeito.</p></div><button type="button" class="saude-btn training-add" data-training-action="new">${icon('fa-plus')} Novo treino</button></div><div class="training-summary"><span><strong>${rows.length}</strong>${rows.length===1?'treino':'treinos'}</span><span><strong>${rows.reduce((sum,row)=>sum+exerciseCount(row),0)}</strong>exercícios</span></div></section>${rows.length?`<div class="training-grid">${rows.map(cardHtml).join('')}</div>`:'<section class="training-card training-empty"><span class="training-type-icon" aria-hidden="true">${icon("fa-dumbbell")}</span><h3>Seu primeiro treino começa aqui</h3><p>Crie seu treino e adicione os exercícios no seu ritmo.</p></section>'}`}
   ${exerciseModalHtml()}${workoutModalHtml()}
  </div>`;
  [root,openModal()].filter(Boolean).forEach(scope=>scope.querySelectorAll?.('button,input,select').forEach(control=>{control.disabled=busy||loading||(loadFailed&&control.dataset.trainingAction!=='reload')||control.dataset.boundary==='1';}));
  placeModals();
  if(focusMove&&!busy){
   const {id,action}=focusMove,find=name=>root.querySelector?.(`[data-training-action="${name}"][data-id="${id}"]`);
   const target=[find(action),find(action==='move-up'?'move-down':'move-up')].find(item=>item&&!item.disabled);
   focusMove=null;target?.focus?.();
  }
 }
 function onKey(event){
  if(event.key!=='Escape'||busy||loading)return;
  if(exerciseEditor){event.preventDefault?.();closeExercise();paint();return;}
  if(editor){event.preventDefault?.();editor=null;paint();}
 }
 async function onChange(event){
  const select=event.target?.closest?.('[data-training-switch]');if(!select||!root.contains(select))return;
  if(busy||loading)return;
  const id=select.value;if(rows.some(row=>row.id===id)&&id!==selected){openWorkout(id);paint();}
 }
 async function onClick(event){
  const backdrop=event.target;
  if(backdrop?.hasAttribute?.('data-training-exercise-modal')||backdrop?.hasAttribute?.('data-training-workout-modal')){
   if(busy||loading)return;
   if(backdrop.hasAttribute('data-training-exercise-modal'))closeExercise();else editor=null;
   paint();return;
  }
  const control=event.target.closest('[data-training-action]');if(!control||!inScope(control))return;
  const {trainingAction:action,id}=control.dataset;
  if(busy||loading)return;
  try{
   if(action==='reload'){await reload();return;}
   if(action==='new')editor={nome:'',tipo:'full_body'};
   if(action==='cancel')editor=null;
   if(action==='edit')editor={...rows.find(row=>row.id===id)};
   if(action==='open')openWorkout(id);
   if(action==='back'){selected=null;editor=null;closeExercise();renaming=false;}
   if(action==='group'){groupId=id;closeExercise();renaming=false;}
   if(action==='rename-group'){renaming=true;focusTarget='[data-training-form="group"] input[name="nome"]';}
   if(action==='cancel-rename'){renaming=false;focusTarget='[data-training-action="rename-group"]';}
   if(action==='move-up'||action==='move-down'){
    const row=workout(),target=group(),items=moveExercise(target.exercicios,id,action==='move-up'?-1:1);
    if(items!==target.exercicios){
     focusMove={id,action};
     await commit(rows.map(item=>item.id===row.id?{...row,grupos:row.grupos.map(g=>g.id===target.id?{...g,exercicios:items}:g)}:item),{optimistic:true});
    }
   }
   if(action==='new-exercise'){exerciseEditor='new';exerciseDraft={nome:'',categoria:''};exerciseError='';focusTarget='[data-training-action="new-exercise"]';}
   if(action==='edit-exercise'){exerciseEditor=id;exerciseDraft=null;exerciseError='';returnFocus=id;}
   if(action==='cancel-exercise')closeExercise();
   if(action==='delete'){
    const row=rows.find(item=>item.id===id);
    if(await confirm({message:`Excluir “${row.nome}” e seus exercícios?`})){
     if(disposed)return;await commit(rows.filter(item=>item.id!==id));if(selected===id)selected=null;editor=null;showAppConfirmation('Treino excluído.');
    }
   }
   if(action==='delete-exercise'){
    const row=workout(),target=group(),item=target.exercicios.find(item=>item.id===id);
    if(await confirm({message:`Excluir o exercício “${item.nome}”?`})){
     if(disposed)return;await persistWorkout({...row,grupos:row.grupos.map(g=>g.id===target.id?{...g,exercicios:g.exercicios.filter(item=>item.id!==id)}:g)});closeExercise();showAppConfirmation('Exercício excluído.');
    }
   }
  }catch(cause){error=cause.message||'Não foi possível salvar o treino local.';}
  paint();
 }
 async function onSubmit(event){
  const form=event.target.closest('[data-training-form]');if(!form||!inScope(form))return;
  event.preventDefault();if(busy||loading||loadFailed)return;
  const values=new FormData(form),nome=String(values.get('nome')||'').trim();
  const isExercise=form.dataset.trainingForm==='exercise';
  if(!isExercise&&!form.reportValidity())return;
  try{
   if(form.dataset.trainingForm==='workout'){
    const tipo=values.get('tipo');
    editor.nome=nome;editor.tipo=tipo;
    if(editor.id){await persistWorkout(updateTraining(rows.find(row=>row.id===editor.id),nome,tipo));if(selected)groupId=workout().grupos[0].id;}
    else {editor.newId ||= crypto.randomUUID();await commit([...rows,{id:editor.newId,...trainingDraft(nome,tipo)}]);}
    editor=null;showAppConfirmation('Treino salvo.');
   }else{
    const row=workout(),target=group();
    if(form.dataset.trainingForm==='group'){
     if(!nome)throw new Error('Informe o nome.');
     if(row.tipo!=='abc')throw new Error('Os dias da semana possuem nomes fixos.');
     await persistWorkout({...row,grupos:row.grupos.map(g=>g.id===target.id?{...g,nome}:g)});renaming=false;showAppConfirmation('Nome salvo.');
    }else{
     const categoriaRaw=String(values.get('categoria')??'').trim();
     exerciseDraft={nome:String(values.get('nome')??''),categoria:categoriaRaw};
     const again=Boolean(event.submitter?.dataset?.trainingAgain);
     let categoria='';
     try{
      if(!nome)throw new Error('Informe o nome do exercício.');
      if(nome.length>120)throw new Error('Use um nome de exercício com até 120 caracteres.');
      categoria=normalizeTrainingCategory(categoriaRaw);
     }catch(invalid){exerciseError=invalid.message;if(!exerciseEditor)exerciseEditor='new';paint();return;}
     exerciseError='';
     const withCategory=item=>{const {categoria:_old,...rest}=item;return categoria?{...rest,categoria}:rest;};
     const editing=Boolean(exerciseEditor)&&exerciseEditor!=='new';
     const items=editing?target.exercicios.map(item=>item.id===exerciseEditor?withCategory({...item,nome}):item):[...target.exercicios,withCategory({id:crypto.randomUUID(),nome})];
     try{await persistWorkout({...row,grupos:row.grupos.map(g=>g.id===target.id?{...g,exercicios:items}:g)});}
     catch(cause){exerciseError=cause.message||'Não foi possível salvar o exercício.';paint();return;}
     if(!editing&&again){exerciseEditor='new';exerciseDraft={nome:'',categoria};}
     else closeExercise();
     showAppConfirmation('Exercício salvo.');
    }
   }
  }catch(cause){error=cause.message||'Não foi possível salvar o treino local.';}
  paint();
 }
 async function reload(){
  loading=true;paint();
  try{const loaded=await repository.load();if(disposed)return;rows=loaded;loadFailed=false;error='';notice='';selected=null;editor=null;closeExercise();renaming=false;}
  catch(cause){error=cause.message||'Não foi possível carregar os treinos.';loadFailed=true;}
  finally{loading=false;paint();}
 }
 root.addEventListener('click',onClick);root.addEventListener('submit',onSubmit);root.addEventListener('keydown',onKey);root.addEventListener('change',onChange);paint();
 if(!local)void reload();
 return ()=>{disposed=true;root.removeEventListener('click',onClick);root.removeEventListener('submit',onSubmit);root.removeEventListener('keydown',onKey);root.removeEventListener('change',onChange);openModal()?.remove();if(typeof document!=='undefined')document.body?.classList?.remove('saude-modal-open');};
}
