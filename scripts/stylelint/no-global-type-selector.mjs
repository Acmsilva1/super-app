/**
 * Regra stylelint do projeto: proíbe seletor de tag "solto" (ex.: `nav {}`,
 * `header .x {}`, `html[data-theme] section {}`), que vaza para qualquer
 * elemento daquele tipo em todos os módulos.
 *
 * Prefixos que só contêm html, body (com ou sem classe), :root, atributos ou
 * pseudo-classes não contam como escopo. O primeiro elemento depois deles precisa ter classe ou
 * id. Tags dentro de um escopo de classe/id (`.fin-list > li`) continuam
 * permitidas.
 *
 * Opção `allowTypes`: tags de base que podem ser estilizadas globalmente de
 * propósito (tipografia de títulos, controles de formulário, foco visível).
 */
import stylelint from 'stylelint';
import selectorParser from 'postcss-selector-parser';

const ruleName = 'superapp/no-global-type-selector';
const messages = stylelint.utils.ruleMessages(ruleName, {
  rejected: (selector) => `Seletor de tag global "${selector}": use uma classe ou um escopo de módulo.`,
});
const ROOT_TYPES = new Set(['html', 'body']);

function compoundsOf(selector) {
  const compounds = [[]];
  selector.each((node) => {
    if (node.type === 'combinator') compounds.push([]);
    else if (node.type !== 'comment') compounds[compounds.length - 1].push(node);
  });
  return compounds.filter((compound) => compound.length);
}

function isRootPrefix(compound) {
  const hasRootTag = compound.some((node) => node.type === 'tag' && ROOT_TYPES.has(node.value.toLowerCase()));
  // `body.view-apps` / `html.dark` são estados da página inteira, não escopo.
  return compound.every((node) => (node.type === 'tag' && ROOT_TYPES.has(node.value.toLowerCase()))
    || node.type === 'attribute'
    || (hasRootTag && (node.type === 'class' || node.type === 'id'))
    || (node.type === 'pseudo' && (!node.nodes?.length || hasRootTag || node.value === ':root')));
}

function isGlobal(selector, allowTypes) {
  for (const compound of compoundsOf(selector)) {
    if (isRootPrefix(compound)) continue;
    const scoped = compound.some((node) => node.type === 'class' || node.type === 'id'
      || node.type === 'attribute' || node.type === 'nesting');
    if (scoped) return false;
    // `header:where(.a, .b > *)` só casa com elementos já filtrados por classe.
    const filteredByList = compound.some((node) => node.type === 'pseudo'
      && /^:(is|where|matches)$/i.test(node.value) && node.nodes?.length
      && node.nodes.every((inner) => !isGlobal(inner, allowTypes) && compoundsOf(inner).some((c) => !isRootPrefix(c))));
    if (filteredByList) return false;
    const tags = compound.filter((node) => node.type === 'tag' || node.type === 'universal');
    if (!tags.length) {
      const pseudoLists = compound.filter((node) => node.type === 'pseudo' && node.nodes?.length);
      return pseudoLists.some((pseudo) => pseudo.nodes.some((inner) => isGlobal(inner, allowTypes)));
    }
    return !tags.every((node) => allowTypes.has(node.type === 'universal' ? '*' : node.value.toLowerCase()));
  }
  return false;
}

const ruleFunction = (enabled, options = {}) => (root, result) => {
  if (!enabled) return;
  const allowTypes = new Set((options.allowTypes || []).map((type) => String(type).toLowerCase()));
  root.walkRules((rule) => {
    if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
    let selectors;
    try {
      selectors = selectorParser().astSync(rule.selector);
    } catch {
      return;
    }
    selectors.each((selector) => {
      if (!isGlobal(selector, allowTypes)) return;
      stylelint.utils.report({ ruleName, result, node: rule, message: messages.rejected(selector.toString().trim()) });
    });
  });
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;

/** Usado nos testes: diz se o seletor seria rejeitado pela regra. */
export function isGlobalSelector(text, allowTypes = []) {
  let global = false;
  const allowed = new Set(allowTypes);
  selectorParser((selectors) => selectors.each((selector) => { global = global || isGlobal(selector, allowed); })).processSync(text);
  return global;
}

export default stylelint.createPlugin(ruleName, ruleFunction);
