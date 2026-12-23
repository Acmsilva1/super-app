export const TRAINING_STYLES_VERSION='2026-12-02-treino-modal-v1';
export const HOME_TRAINING_STYLE_ID='home-training-quick-styles-v1';

// CSS do atalho da home. Injetado via <style>.textContent (não via innerHTML),
// porque o DOMPurify do app remove tags <style> e <link> de qualquer innerHTML.
export const HOME_TRAINING_STYLES=`
/* Atalho "Meu treino" da tela inicial: o overlay vive no body, fora de #window-saude. */[data-home-training-overlay]{position:fixed;inset:0;z-index:1300;display:grid;place-items:center;padding:max(.6rem,env(safe-area-inset-top)) .6rem max(.6rem,env(safe-area-inset-bottom));background:#020617bd;backdrop-filter:blur(4px)}.home-training-picker{display:flex;flex-direction:column;width:min(100%,26rem);max-height:calc(100dvh - 1.2rem - env(safe-area-inset-top) - env(safe-area-inset-bottom));overflow:hidden auto;overscroll-behavior:contain;scrollbar-width:thin;box-sizing:border-box;background:var(--bk-surface,#fff);color:var(--bk-ink,#20463c);border-radius:1rem;padding:.6rem .8rem .7rem;font-family:var(--bk-font,Arial,sans-serif);box-shadow:0 18px 60px #0005}.home-training-picker *,.home-training-picker *::before,.home-training-picker *::after{box-sizing:border-box}.home-training-picker header{display:flex;align-items:center;gap:.45rem;flex:none;padding-bottom:.45rem;margin-bottom:.35rem}.home-training-picker header h3{margin:0;font-size:1rem;line-height:1.2;white-space:nowrap;text-transform:uppercase;letter-spacing:.02em}.home-training-picker[data-training-mode="view"] header h3 span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}.home-training-top{display:flex;align-items:center;gap:.4rem;flex:1;min-width:0}.home-training-top:empty{display:none}.home-training-picker header h3:not(:only-of-type){flex:none}.home-training-picker:not([data-training-mode="view"]) header h3{flex:1}.home-training-picker button,.home-training-picker select{font:inherit;min-height:2.5rem;border:1px solid var(--bk-line,#d1d3d4);border-radius:.6rem;background:var(--bk-surface,#fff);color:var(--bk-ink,#20463c);padding:.4rem .7rem}.home-training-picker button{cursor:pointer}.home-training-picker p{font-size:.85rem;line-height:1.45;margin:.35rem 0}.home-training-picker label{display:grid;gap:.3rem;margin:.55rem 0;font-size:.8rem;font-weight:600}.home-training-picker select{width:100%;min-width:0}.home-training-picker header .home-training-top-workout{flex:1;width:auto;min-height:2.35rem;padding:.3rem .55rem;font-weight:700;font-size:.95rem}.home-training-picker header .home-training-profile-chip{display:inline-flex;align-items:center;gap:.3rem;flex:none;max-width:7.5rem;min-height:2.35rem;padding:.3rem .6rem;border-radius:999px;font-size:.8rem;font-weight:600}.home-training-profile-chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.home-training-picker header [data-training-close]{flex:none;width:2.35rem;min-height:2.35rem;padding:0;font-size:1.25rem;line-height:1}.home-training-picker .home-training-ok{width:100%;margin:.5rem 0 .2rem;border-color:var(--bk-primary,#cc0000);background:var(--bk-primary,#cc0000);color:var(--bk-primary-ink,#fff);font-weight:700}.home-training-picker .home-training-ok[disabled]{opacity:.55;cursor:default}.home-training-tabs{display:grid;grid-template-columns:repeat(auto-fit,minmax(2.6rem,1fr));gap:.3rem;margin:0 0 .35rem;padding:0;overflow:visible}.home-training-tabs button{min-width:0;min-height:2.35rem;padding:.3rem .2rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:.8rem;font-weight:600}.home-training-tabs button[aria-pressed="true"]{background:var(--bk-primary,#cc0000);color:var(--bk-primary-ink,#fff);border-color:var(--bk-primary,#cc0000)}.home-training-list{list-style:none;padding:0;margin:.3rem 0 .2rem;display:grid;gap:.3rem}.home-training-list li{display:flex;align-items:center;gap:.6rem;min-height:2.6rem;padding:.4rem .65rem;border:1px solid var(--bk-line,#d1d3d4);border-radius:.6rem;font-size:.9rem;line-height:1.3;overflow-wrap:anywhere}.home-training-list .number{display:grid;place-items:center;flex:none;width:1.55rem;height:1.55rem;border-radius:.45rem;background:var(--bk-bg,#f3f7f3);color:var(--bk-primary,#cc0000);font-size:.75rem;font-weight:700}.home-training-detail{padding-top:.15rem}.home-training-meta{color:var(--bk-muted,#4b6e61);margin:.15rem 0 .3rem;font-size:.78rem!important}.home-training-picker .home-training-manage{display:block;width:auto;margin:.45rem auto 0;min-height:2.1rem;padding:.2rem .6rem;border-color:transparent;background:transparent;color:var(--bk-muted,#4b6e61);font-size:.76rem!important;text-decoration:underline}.home-training-picker [role="alert"]{color:#a02220}.home-training-picker :is(button,select):focus-visible{outline:3px solid var(--bk-primary,#cc0000);outline-offset:2px}@media (max-width:380px){.home-training-picker{padding:.5rem .6rem .6rem}.home-training-tabs{gap:.22rem}.home-training-tabs button{font-size:.76rem}}
`;

function canInject(documentRef){
 return typeof documentRef!=='undefined'&&typeof documentRef.createElement==='function'&&documentRef.head&&typeof documentRef.head.appendChild==='function';
}

export function ensureTrainingStyles(documentRef=typeof document==='undefined'?undefined:document){
 if(!canInject(documentRef))return;
 const href=new URL('./styles.css?v=2026-12-02-treino-modal-v1',import.meta.url).href;
 const existing=documentRef.querySelector('link[data-training-styles]');
 if(existing){if(existing.getAttribute('href')!==href&&existing.href!==href)existing.href=href;return;}
 const link=documentRef.createElement('link');
 link.rel='stylesheet';
 link.href=href;
 link.dataset.trainingStyles='';
 documentRef.head.appendChild(link);
}

export function ensureHomeTrainingStyles(documentRef=typeof document==='undefined'?undefined:document){
 if(!canInject(documentRef))return;
 ensureTrainingStyles(documentRef);
 let style=documentRef.getElementById(HOME_TRAINING_STYLE_ID);
 if(!style){
  style=documentRef.createElement('style');
  style.id=HOME_TRAINING_STYLE_ID;
  documentRef.head.appendChild(style);
 }
 style.textContent=HOME_TRAINING_STYLES;
}
