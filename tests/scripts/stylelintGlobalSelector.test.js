import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import stylelint from 'stylelint';
import { isGlobalSelector } from '../../scripts/stylelint/no-global-type-selector.mjs';

const ALLOW = ['*', 'h1', 'a', 'button', 'input'];

describe('regra superapp/no-global-type-selector', () => {
  it.each([
    'nav', 'header', 'header .logo', 'nav a', 'section', '[data-theme="light"] header',
    'html[data-theme] nav', 'body.view-apps > header', 'header:where(div)', 'header:where(.a, div)',
  ])('rejeita seletor de tag global: %s', (selector) => {
    expect(isGlobalSelector(selector, ALLOW)).toBe(true);
  });

  it.each([
    '.site-header', '.site-nav a', '.fin-list > li', '#app section', 'html[data-theme] .site-header',
    'body.auth-locked > .site-header', 'h1', 'a:hover', 'button:focus-visible', '*', '[hidden]',
    'header:where(.hero, .profile-admin-header)', 'header:where(.home-training-picker > *)', ':is(.a, .b) nav',
  ])('aceita seletor com escopo ou tag de base: %s', (selector) => {
    expect(isGlobalSelector(selector, ALLOW)).toBe(false);
  });

  it('roda dentro do stylelint com a configuração do projeto', async () => {
    const { results } = await stylelint.lint({
      code: '.ok { color: red; }\nnav { display: flex; }\n',
      configFile: fileURLToPath(new URL('../../stylelint.config.mjs', import.meta.url)),
      configBasedir: fileURLToPath(new URL('../..', import.meta.url)),
    });
    const rules = results[0].warnings.map((warning) => warning.rule);
    expect(rules).toEqual(['superapp/no-global-type-selector']);
    expect(results[0].warnings[0].line).toBe(2);
  });
});
