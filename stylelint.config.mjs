export default {
  plugins: ['./scripts/stylelint/no-global-type-selector.mjs'],
  overrides: [{ files: ['**/*.html'], customSyntax: 'postcss-html' }],
  rules: {
    // Tags de base estilizadas globalmente de propósito. Tags de layout
    // (nav, header, section, main, footer, aside...) precisam de classe.
    'superapp/no-global-type-selector': [true, {
      allowTypes: ['*', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'a', 'button', 'input', 'select', 'option', 'textarea'],
    }],
  },
};
