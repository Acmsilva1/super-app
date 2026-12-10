/** Helpers compartilhados do SUPERAPP (antes globais do script inline do index.html). */
export const showAppConfirmation = (message) => import('../../lib/uiConfirmation.js').then((ui) => ui.showAppConfirmation(message));

export function escapeHtml(s) {
  if (s == null) return '';
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

/** O tema é sempre claro. */
export function applyLightTheme() {
  document.documentElement.setAttribute('data-theme', 'light');
  try { localStorage.removeItem('superapp-dark-mode'); } catch (_) {}
}
