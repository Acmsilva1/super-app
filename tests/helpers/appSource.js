import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n?/g, '\n');

/** CSS que antes ficava inline no index.html, na ordem em que é carregado. */
export const SHELL_STYLES = ['base', 'app-header', 'home', 'windows', 'fluxograma', 'financeiro-shell', 'lista-compras', 'modals', 'utilities'];
/** Módulos do app que antes eram o script inline (ordem de leitura). */
export const APP_MODULES = ['shared', 'auth', 'core', 'admin', 'apps', 'dialogs', 'windows', 'financeiro', 'fluxograma', 'listaCompras', 'datetime', 'notifications', 'bootstrap'];

export const indexHtml = () => read('index.html');
export const shellCss = () => SHELL_STYLES.map((name) => read(`styles/${name}.css`)).join('\n');
/** Funções de visão e stores extraídas dos módulos (HTML puro e estado). */
export const VIEW_MODULES = ['features/financeiro/fixasView.js', 'features/financeiro/fixasPatch.js', 'features/financeiro/store.js', 'features/lista_compras/view.js', 'features/lista_compras/store.js', 'features/app/store.js'];
export const appJs = () => [...APP_MODULES.map((name) => read(`features/app/${name}.js`)), ...VIEW_MODULES.map(read)].join('\n');
/** Tudo o que o index.html antigo continha: marcação, CSS e script do app. */
export const appSource = () => [indexHtml(), shellCss(), appJs()].join('\n');

const METHOD_HEAD = /^ {2}(?:async )?([A-Za-z_$][\w$]*)\(/;

/** Lista os métodos de um módulo do app (mixin ou classe) com o texto de cada um. */
function methodsOf(file) {
  const lines = read(`features/app/${file}.js`).split('\n');
  const methods = [];
  let current = null;
  for (const line of lines) {
    const head = METHOD_HEAD.exec(line);
    if (head) { current = { name: head[1], lines: [] }; methods.push(current); }
    if (current) current.lines.push(line);
  }
  return methods.map(({ name, lines: body }) => {
    const text = body.join('\n').replace(/\s+$/, '').replace(/\n\};?$/, '').replace(/,$/, '');
    return { name, text };
  });
}

/**
 * Código-fonte de um método (ou de um trecho de métodos consecutivos, de `name`
 * até antes de `next`), pronto para virar corpo de classe em `new Function`.
 */
export function method(name, next) {
  for (const file of APP_MODULES) {
    const list = methodsOf(file);
    const start = list.findIndex((item) => item.name === name);
    if (start < 0) continue;
    let end = next ? list.findIndex((item, index) => index > start && item.name === next) : start + 1;
    if (end < 0) end = start + 1;
    return `${list.slice(start, end).map((item) => item.text).join('\n')}\n`;
  }
  throw new Error(`método não encontrado: ${name}`);
}
