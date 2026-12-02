export const TRAINING_STYLES_VERSION='2026-12-02-treino-modal-v1';
export const HOME_TRAINING_STYLE_ID='home-training-quick-styles-v1';

// CSS do atalho da home. Injetado via <style>.textContent (não via innerHTML),
// porque o DOMPurify do app remove tags <style> e <link> de qualquer innerHTML.
export const HOME_TRAINING_STYLES=`
[data-home-training-overlay]{position:fixed;inset:0;z-index:1300;display:grid;place-items:center;padding:max(1rem,env(safe-area-inset-top)) 1rem max(1rem,env(safe-area-inset-bottom));background:#020617bd;backdrop-filter:blur(4px)}
.home-training-picker{width:min(100%,29rem);max-height:85dvh;overflow:auto;box-sizing:border-box;background:var(--bk-surface,#fff);color:var(--bk-ink,#20463c);border-radius:1rem;padding:1.2rem;font-family:var(--bk-font,Arial,sans-serif);box-shadow:0 18px 60px #0005}
.home-training-picker header{display:flex;justify-content:space-between;align-items:center;gap:1rem}.home-training-picker h3{margin:0;font-size:1.1rem}
.home-training-picker button,.home-training-picker select{font:inherit;min-height:2.7rem;border:1px solid var(--bk-line,#d1d3d4);border-radius:.7rem;background:var(--bk-surface,#fff);color:var(--bk-ink,#20463c);padding:.6rem .85rem}
.home-training-picker button{cursor:pointer}.home-training-picker p{font-size:.85rem;line-height:1.5}
.home-training-picker label{display:grid;gap:.4rem;margin:.85rem 0;font-size:.8rem;font-weight:600}.home-training-picker select{width:100%;box-sizing:border-box}
.home-training-tabs{display:flex;gap:.4rem;overflow:auto;padding:.5rem 0;margin:.6rem 0}.home-training-tabs button{white-space:nowrap;font-size:.8rem}
.home-training-tabs button[aria-pressed="true"]{background:var(--bk-primary,#327746);color:var(--bk-primary-ink,#fff);border-color:var(--bk-primary,#327746)}
.home-training-list{list-style:none;padding:0;margin:.75rem 0}.home-training-list li{display:flex;align-items:center;gap:.7rem;padding:.85rem;border:1px solid var(--bk-line,#d1d3d4);border-radius:.7rem;margin:.45rem 0;font-size:.9rem;overflow-wrap:anywhere}
.home-training-list .number{display:grid;place-items:center;flex:none;width:1.7rem;height:1.7rem;border-radius:.5rem;background:var(--bk-bg,#f3f7f3);color:var(--bk-primary,#327746);font-size:.75rem;font-weight:700}
.home-training-detail{border-top:1px solid var(--bk-line,#d1d3d4);padding-top:.85rem;margin-top:.85rem}.home-training-meta{color:var(--bk-muted,#4b6e61);margin:.4rem 0}
.home-training-manage{width:100%;margin-top:.75rem;font-size:.8rem!important}.home-training-picker [role="alert"]{color:#a02220}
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
