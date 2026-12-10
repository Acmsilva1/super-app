/** Aviso discreto de "sem conexão" e retorno automático quando a rede volta. */

const stamp = (ms) => new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
}).format(new Date(ms)).replace(',', ' às');

export function offlineMessage(savedAt) {
  return savedAt
    ? `Sem conexão. Mostrando os dados salvos em ${stamp(savedAt)}. Alterações ficam indisponíveis.`
    : 'Sem conexão. Alterações ficam indisponíveis.';
}

/**
 * Cria o aviso (escondido) e o liga aos eventos de conexão.
 * onReconnect roda uma vez quando a rede volta depois de o aviso ter aparecido.
 */
export function installOfflineBanner({ doc = document, win = window, onReconnect = () => {} } = {}) {
  const banner = doc.createElement('div');
  banner.className = 'offline-banner';
  banner.setAttribute('role', 'status');
  banner.hidden = true;
  doc.body.appendChild(banner);
  banner.title = 'Toque para fechar o aviso';
  let visible = false;
  let dismissed = false;
  const show = (savedAt) => {
    visible = true;
    banner.textContent = offlineMessage(savedAt);
    banner.hidden = dismissed;
  };
  const hide = () => {
    if (!visible) return;
    banner.hidden = true;
    visible = false;
    dismissed = false;
    onReconnect();
  };
  // O aviso cobre o topo da janela; tocar nele o esconde até a próxima queda de conexão.
  banner.addEventListener('click', () => { dismissed = true; banner.hidden = true; });
  win.addEventListener('superapp:connection', (event) => {
    if (event.detail?.offline) show(event.detail.savedAt);
    else hide();
  });
  win.addEventListener('online', () => { if (visible) hide(); });
  return { banner, show, hide, isVisible: () => visible };
}
