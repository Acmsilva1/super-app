// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import createDOMPurify from 'dompurify';
import {HOME_TRAINING_STYLE_ID,HOME_TRAINING_STYLES,TRAINING_STYLES_VERSION} from '../../features/treino/ensureStyles.js';
import {openHomeTrainingQuick} from '../../features/treino/homeTrainingQuick.js';
import {trainingDraft} from '../../features/treino/localStore.js';

const profile={id:1,nome:'André'};
const workout={id:'treino-1',...trainingDraft('Hipertrofia','abc')};
workout.grupos[0].nome='Costas';
workout.grupos[0].exercicios=[{id:'ex-1',nome:'Remada'}];
workout.grupos[1].nome='Perna';
workout.grupos[2].nome='Peito';

function hookDomPurify(){
 const purifier=createDOMPurify(window);
 const descriptor=Object.getOwnPropertyDescriptor(Element.prototype,'innerHTML');
 let parsing=false;
 Object.defineProperty(Element.prototype,'innerHTML',{configurable:true,...descriptor,set(value){
  if(parsing)return descriptor.set.call(this,value);
  parsing=true;
  try{return descriptor.set.call(this,purifier.sanitize(String(value),{FORBID_TAGS:['script','iframe','object','embed','base','meta','link']}));}
  finally{parsing=false;}
 }});
 return ()=>Object.defineProperty(Element.prototype,'innerHTML',descriptor);
}

let restore;
beforeEach(()=>{
 restore=hookDomPurify();
 vi.stubGlobal('__superAppRuntimeMode','remote');
 vi.stubGlobal('localStorage',{getItem:()=>null,setItem(){}});
 const row={id:'treino-1',...trainingDraft('Hipertrofia','abc')};
 row.grupos[0].nome='Costas';row.grupos[0].exercicios=[{id:'ex-1',nome:'Remada'}];
 row.grupos[1].nome='Perna';row.grupos[2].nome='Peito';
 vi.stubGlobal('fetch',vi.fn(async url=>{
  const resource=new URL(url,'https://app.test').searchParams.get('resource');
  return {ok:true,json:async()=>({rows:resource==='perfis'?[profile]:[row]})};
 }));
});
afterEach(()=>{
 restore?.();
 document.querySelector('[data-home-training-overlay]')?.remove();
 document.getElementById(HOME_TRAINING_STYLE_ID)?.remove();
 document.querySelectorAll('link[data-training-styles]').forEach(node=>node.remove());
 vi.unstubAllGlobals();
});

it('a sanitização do app remove <style> do innerHTML, mas o atalho ainda carrega o CSS pelo head',async()=>{
 const probe=document.createElement('div');
 probe.innerHTML='<style>.broken{color:red}</style><link rel="stylesheet" href="/x.css"><section class="home-training-picker">ok</section>';
 expect(probe.querySelector('style')).toBeNull();
 expect(probe.querySelector('link')).toBeNull();
 expect(probe.querySelector('.home-training-picker')?.textContent).toBe('ok');

 await openHomeTrainingQuick();
 document.querySelector('[data-training-confirm]')?.click();
 const overlay=document.querySelector('[data-home-training-overlay]');
 expect(overlay).not.toBeNull();
 expect(overlay.querySelector('style')).toBeNull();
 expect(overlay.querySelector('.home-training-picker')).not.toBeNull();
 expect(overlay.querySelector('#home-training-title')?.textContent).toMatch(/Meu treino/);
 expect(overlay.textContent).toContain('Hipertrofia');
 expect(overlay.textContent).toContain('Remada');

 const injected=document.getElementById(HOME_TRAINING_STYLE_ID);
 expect(injected).toBeTruthy();
 expect(injected.parentElement).toBe(document.head);
 expect(injected.textContent).toContain(HOME_TRAINING_STYLES.trim().slice(0,40));
 expect(injected.textContent).toContain('[data-home-training-overlay]');
 const sheet=document.querySelector('link[data-training-styles]');
 expect(sheet).toBeTruthy();
 expect(sheet.parentElement).toBe(document.head);
 expect(sheet.getAttribute('href')||sheet.href).toContain('styles.css');
 expect(sheet.getAttribute('href')||sheet.href).toContain(TRAINING_STYLES_VERSION);
});
