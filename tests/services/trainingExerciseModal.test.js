import {beforeEach,afterEach,expect,it,vi} from 'vitest';
import {JSDOM} from 'jsdom';
import {readTrainings} from '../../features/treino/localStore.js';
import {mountTrainingPrototype} from '../../features/treino/index.js';
vi.mock('../../lib/uiConfirmation.js',()=>({showAppConfirmation:vi.fn()}));

let dom,storage,root,dispose;
const profile={id:1,nome:'Perfil teste',created_by:'owner-a'};
beforeEach(()=>{
 dom=new JSDOM('<!doctype html><body><div id="window-saude"><div id="root"></div></div><div id="saude-modal-portal"></div></body>',{url:'http://localhost/'});
 vi.stubGlobal('window',dom.window);vi.stubGlobal('document',dom.window.document);vi.stubGlobal('FormData',dom.window.FormData);
 vi.stubGlobal('__superAppRuntimeMode','offline');
 const values=new Map();storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 vi.stubGlobal('localStorage',storage);
 root=document.getElementById('root');
});
afterEach(()=>{dispose?.();dispose=null;vi.unstubAllGlobals();dom.window.close();});

const portal=()=>document.getElementById('saude-modal-portal');
const modal=()=>portal().querySelector('[data-training-exercise-modal],[data-training-workout-modal]')||root.querySelector('[data-training-exercise-modal],[data-training-workout-modal]');
const clickAction=(action,id)=>{
 const scope=modal()||root;
 const control=[...scope.querySelectorAll('[data-training-action="'+action+'"]'),...root.querySelectorAll('[data-training-action="'+action+'"]')].find(node=>!id||node.dataset.id===id);
 if(!control)throw new Error('ação não encontrada: '+action);
 control.click();
 return new Promise(resolve=>setTimeout(resolve,0));
};
const fill=(nome,categoria)=>{const form=modal().querySelector('form');form.querySelector('[name="nome"]').value=nome;if(categoria!==undefined)form.querySelector('[name="categoria"]').value=categoria;};
const submitModal=(again=false)=>{
 const form=modal().querySelector('form');
 const submitter=again?form.querySelector('[data-training-again]'):form.querySelector('button[type="submit"]');
 form.dispatchEvent(new dom.window.SubmitEvent('submit',{bubbles:true,cancelable:true,submitter}));
 return new Promise(resolve=>setTimeout(resolve,0));
};
const pressEscape=()=>{(modal()||root).dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));};
const exercises=(group=0)=>readTrainings(profile)[0].grupos[group].exercicios;

async function openWorkout(tipo='full_body',items=[]){
 dispose=mountTrainingPrototype(root,{profile,confirm:async()=>true});
 await clickAction('new');
 const form=modal().querySelector('form');form.querySelector('[name="nome"]').value='Meu treino';form.querySelector('[name="tipo"]').value=tipo;
 form.dispatchEvent(new dom.window.SubmitEvent('submit',{bubbles:true,cancelable:true}));
 await new Promise(resolve=>setTimeout(resolve,0));
 await clickAction('open',readTrainings(profile)[0].id);
 for(const [nome,categoria,group] of items){
  if(group)await clickAction('group',group);
  await clickAction('new-exercise');fill(nome,categoria);await submitModal();
 }
 if(items.some(item=>item[2]))await clickAction('group',readTrainings(profile)[0].grupos[0].id);
}

it('a aba de treino aberto não empilha mais o formulário de exercício e destaca o botão Novo exercício',async()=>{
 await openWorkout('full_body',[['Supino','peito']]);
 expect(root.querySelector('form[data-training-form="exercise"]')).toBeNull();
 const add=root.querySelector('[data-training-action="new-exercise"]');
 expect(add.classList.contains('training-add')).toBe(true);
 expect(add.textContent).toContain('Novo exercício');
 const item=root.querySelector('.training-exercise-list .training-exercise');
 expect(item.querySelector('.training-exercise-number').textContent).toBe('1');
 expect(item.querySelector('[data-training-action="edit-exercise"]').getAttribute('aria-label')).toBe('Editar Supino');
 expect(item.querySelector('[data-training-action="delete-exercise"]').getAttribute('aria-label')).toBe('Excluir Supino');
 expect(root.querySelector('[data-training-switch]')).toBeNull();
});

it('dias da semana e divisões ABC viram abas em grade com a contagem de exercícios',async()=>{
 await openWorkout('semanal',[['Corrida','','dia-0'],['Remada','','dia-0'],['Agachamento','','dia-2']]);
 const tabs=[...root.querySelectorAll('.training-tabs button')];
 expect(root.querySelector('.training-tabs').dataset.trainingTabs).toBe('semanal');
 expect(tabs.map(tab=>tab.querySelector('.training-tab-label').textContent)).toEqual(['Seg','Ter','Qua','Qui','Sex','Sáb','Dom']);
 expect(tabs.map(tab=>tab.querySelector('.training-tab-count').textContent)).toEqual(['2','0','1','0','0','0','0']);
 expect(tabs[0].getAttribute('aria-label')).toBe('Segunda-feira, 2 exercícios');
 await clickAction('back');
});

it('renomear divisão ABC fica escondido atrás de Renomear e salva pelo formulário compacto',async()=>{
 await openWorkout('abc');
 expect(root.querySelector('form[data-training-form="group"]')).toBeNull();
 expect([...root.querySelectorAll('.training-tabs .training-tab-label')].map(node=>node.textContent)).toEqual(['A','B','C']);
 await clickAction('rename-group');
 const form=root.querySelector('form[data-training-form="group"]');
 form.querySelector('[name="nome"]').value='Peito e tríceps';
 form.dispatchEvent(new dom.window.SubmitEvent('submit',{bubbles:true,cancelable:true}));
 await new Promise(resolve=>setTimeout(resolve,0));
 expect(readTrainings(profile)[0].grupos[0].nome).toBe('Peito e tríceps');
 expect(root.querySelector('form[data-training-form="group"]')).toBeNull();
 expect(root.querySelector('.training-list-title h3').textContent).toBe('Peito e tríceps');
});

it('trocar treino pelo seletor do topo abre o outro treino',async()=>{
 await openWorkout('full_body',[['Supino','']]);
 await clickAction('back');
 await clickAction('new');
 const form=modal().querySelector('form');form.querySelector('[name="nome"]').value='Semana';form.querySelector('[name="tipo"]').value='semanal';
 form.dispatchEvent(new dom.window.SubmitEvent('submit',{bubbles:true,cancelable:true}));
 await new Promise(resolve=>setTimeout(resolve,0));
 await clickAction('open',readTrainings(profile)[0].id);
 const select=root.querySelector('[data-training-switch]');
 expect(select.options).toHaveLength(2);
 select.value=readTrainings(profile)[1].id;
 select.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
 expect(root.querySelector('.training-detail-title h3').textContent).toBe('Semana');
 expect(root.querySelectorAll('.training-tabs button')).toHaveLength(7);
});

it('novo exercício abre o modal próprio no portal, com título, treino e dia, e foco no nome',async()=>{
 await openWorkout('semanal');
 await clickAction('group','dia-1');
 await clickAction('new-exercise');
 const dialog=portal().querySelector('[data-training-exercise-modal] [role="dialog"]');
 expect(dialog).not.toBeNull();
 expect(dialog.querySelector('h3').textContent).toBe('Novo exercício');
 expect([...dialog.querySelectorAll('.training-modal-chip')].map(node=>node.textContent)).toEqual(['Meu treino','Terça-feira']);
 expect(dialog.querySelector('[data-training-again]')).not.toBeNull();
 expect(document.activeElement).toBe(dialog.querySelector('[name="nome"]'));
 expect(document.body.classList.contains('saude-modal-open')).toBe(true);
 fill('Puxada frontal','costas');await submitModal();
 expect(modal()).toBeNull();
 expect(exercises(1)).toMatchObject([{nome:'Puxada frontal',categoria:'costas'}]);
 expect(document.body.classList.contains('saude-modal-open')).toBe(false);
 expect(root.textContent).toContain('Puxada frontal');
});

it('Salvar e adicionar outro grava, mantém o modal aberto e limpa o nome para o próximo',async()=>{
 await openWorkout('full_body');
 await clickAction('new-exercise');
 fill('Supino','peito');await submitModal(true);
 expect(exercises()).toMatchObject([{nome:'Supino',categoria:'peito'}]);
 expect(modal()).not.toBeNull();
 expect(modal().querySelector('h3').textContent).toBe('Novo exercício');
 expect(modal().querySelector('[name="nome"]').value).toBe('');
 expect(modal().querySelector('[name="categoria"]').value).toBe('peito');
 fill('Crucifixo','peito');await submitModal();
 expect(modal()).toBeNull();
 expect(exercises().map(item=>item.nome)).toEqual(['Supino','Crucifixo']);
});

it('validação inline: nome vazio ou só espaços não grava e mostra o erro dentro do modal',async()=>{
 await openWorkout('full_body');
 await clickAction('new-exercise');
 fill('   ','');await submitModal();
 const error=modal().querySelector('#training-exercise-error');
 expect(error.hidden).toBe(false);
 expect(error.textContent).toBe('Informe o nome do exercício.');
 expect(modal().querySelector('[name="nome"]').getAttribute('aria-invalid')).toBe('true');
 expect(exercises()).toEqual([]);
 fill('<b>Rosca</b>','');await submitModal();
 expect(exercises()[0].nome).toBe('<b>Rosca</b>');
 expect(root.querySelector('.training-exercise-text strong b')).toBeNull();
 expect(root.querySelector('.training-exercise-text strong').textContent).toBe('<b>Rosca</b>');
});

it('editar exercício usa o mesmo modal, sem Salvar e adicionar outro, e grava nome e categoria',async()=>{
 await openWorkout('full_body',[['Supino','peito']]);
 await clickAction('edit-exercise',exercises()[0].id);
 const dialog=modal();
 expect(dialog.querySelector('h3').textContent).toBe('Editar exercício');
 expect(dialog.querySelector('[data-training-again]')).toBeNull();
 expect(dialog.querySelector('[name="nome"]').value).toBe('Supino');
 expect(dialog.querySelector('[name="categoria"]').value).toBe('peito');
 fill('Supino inclinado','ombros');await submitModal();
 expect(modal()).toBeNull();
 expect(exercises()[0]).toMatchObject({nome:'Supino inclinado',categoria:'ombros'});
});

it('erro ao salvar mantém o modal aberto com o que foi digitado',async()=>{
 await openWorkout('full_body');
 await clickAction('new-exercise');
 const real=storage.setItem;storage.setItem=()=>{throw new Error('Falha ao gravar');};
 fill('Leg press','quadriceps');await submitModal();
 storage.setItem=real;
 expect(modal()).not.toBeNull();
 expect(modal().querySelector('#training-exercise-error').textContent).toBe('Falha ao gravar');
 expect(modal().querySelector('[name="nome"]').value).toBe('Leg press');
 expect(modal().querySelector('[name="categoria"]').value).toBe('quadriceps');
 fill('Leg press','quadriceps');await submitModal();
 expect(modal()).toBeNull();
 expect(exercises()).toMatchObject([{nome:'Leg press',categoria:'quadriceps'}]);
});

it('Escape, fundo e Cancelar fecham o modal de exercício sem gravar; novo treino também abre em modal',async()=>{
 await openWorkout('full_body',[['Supino','peito']]);
 await clickAction('edit-exercise',exercises()[0].id);fill('Outro','');pressEscape();
 expect(modal()).toBeNull();
 await clickAction('new-exercise');
 modal().dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));
 expect(modal()).toBeNull();
 await clickAction('new-exercise');await clickAction('cancel-exercise');
 expect(modal()).toBeNull();
 expect(exercises()[0].nome).toBe('Supino');
 await clickAction('edit',readTrainings(profile)[0].id);
 expect(portal().querySelector('[data-training-workout-modal] h3').textContent).toBe('Editar treino');
 expect(root.querySelector('.training-prototype > .training-card form')).toBeNull();
 pressEscape();
 expect(modal()).toBeNull();
});
