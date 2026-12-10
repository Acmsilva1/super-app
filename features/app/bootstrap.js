/** Inicialização do app: instância global, delegação de cliques, PWA e instalação. */
import { SuperApp } from './superApp.js';
import { applyLightTheme, showAppConfirmation } from './shared.js';
import { installOfflineBanner } from './offlineBanner.js';

applyLightTheme();

// Inicializar SUPERAPP
const superApp = new SuperApp();
window.superApp = superApp;
document.addEventListener('click', async (event) => {
    if (event.target.closest('[data-privacy-open]')) {
        (await import('../auth/privacy.js')).openPrivacyCenter();
    }
});

document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-ui-command]');
    if (!button || button.disabled) return;
    const command = button.dataset.uiCommand;
    if (command === 'goHome' || command === 'closeWindow') {
        superApp[command](button.dataset.uiWindow);
        return;
    }
    const commands = {openColorModal: () => window.openColorModal?.(),
        toggleShapeMenu: () => window.toggleShapeMenu?.(),
        setNodeShape: () => window.setNodeShape?.(button.dataset.uiArgument),
        addNode: () => window.addNode?.(),
        centerView: () => window.centerView?.(),
        exportToPNG: () => window.exportToPNG?.(),
        closeColorModal: () => window.closeColorModal?.(),
        resetActiveColor: () => window.resetActiveColor?.(),
        toggleDisconnectFromMenu: () => window.toggleDisconnectFromMenu?.(),
        renameProject: () => window.renameProject?.(),
        toggleViewMode: () => window.toggleViewMode?.(),
        addTextLabel: () => window.addTextLabel?.(),
        toggleConnectionFromMenu: () => window.toggleConnectionFromMenu?.(),
        deleteNode: () => window.deleteNode?.(),
        closeRenameModal: () => window.closeRenameModal?.(),
        saveProjectName: () => window.saveProjectName?.()};
    if (Object.hasOwn(commands, command)) commands[command]();
});

window._superappPwaUpdatePending = false;

// Aviso de "sem conexão": aparece quando uma leitura é atendida pelo último estado salvo.
installOfflineBanner({
    onReconnect: () => {
        showAppConfirmation('Conexão restabelecida.');
        [...superApp.openWindows.keys()].forEach((appId) => superApp.refreshAppContent(appId));
    },
});

// ============================================
// EXEMPLO DE COMO INTEGRAR COM BACKEND
// ============================================

/*
// Exemplo 1: Carregar dados quando página carrega
window.addEventListener('load', async () => {
    try {
        const [appsRes, statsRes, roadmapRes] = await Promise.all([
            fetch('/api/apps'),
            fetch('/api/statistics'),
            fetch('/api/roadmap')
        ]);

        const apps = await appsRes.json();
        const stats = await statsRes.json();
        const roadmap = await roadmapRes.json();

        superApp.setApps(apps);
        superApp.setStatistics(stats);
        superApp.setRoadmap(roadmap);
    } catch (error) {
        console.error('Erro ao carregar dados:', error);
    }
});

// Exemplo 2: Atualizar dados a cada 30 segundos
setInterval(async () => {
    try {
        const response = await fetch('/api/statistics');
        const stats = await response.json();
        superApp.setStatistics(stats);
    } catch (error) {
        console.error('Erro ao atualizar estatísticas:', error);
    }
}, 30000);

// Exemplo 3: Usar WebSocket para atualizações em tempo real
const ws = new WebSocket('ws://seu-backend.com/api/updates');
ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.type === 'apps') superApp.setApps(data.payload);
    if (data.type === 'statistics') superApp.setStatistics(data.payload);
    if (data.type === 'roadmap') superApp.setRoadmap(data.payload);
};
*/

// PWA: instalacao guiada pelo botao do cabecalho.
let deferredInstallPrompt = null;
const pwaInstallBtn = document.getElementById('pwaInstallBtn');
const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || (navigator.maxTouchPoints && window.innerWidth < 1024);
const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
function updateInstallButton() {
    if (!pwaInstallBtn) return;
    if (isStandalone) { pwaInstallBtn.style.display = 'none'; return; }
    pwaInstallBtn.style.display = (deferredInstallPrompt || isMobile) ? 'inline-flex' : 'none';
}
function showManualInstallInstructions() {
    const message = isIos
        ? 'Para instalar no iPhone:\n\n1. Abra no Safari\n2. Toque em Compartilhar\n3. Escolha "Adicionar a Tela de Inicio"\n4. Confirme em "Adicionar"'
        : 'Para instalar como app:\n\n1. Toque no menu do navegador\n2. Escolha "Instalar app" ou "Adicionar a tela inicial"\n3. Confirme a instalacao';
    if (window.superApp?.showAlert) {
        void window.superApp.showAlert('Instalar app', message);
        return;
    }
    const overlay = document.createElement('div');
    overlay.className = 'app-confirm-overlay';
    overlay.innerHTML = `<div class="app-confirm-modal" role="alertdialog" aria-modal="true"><h4>Instalar app</h4><p style="white-space:pre-wrap"></p><div class="app-confirm-actions"><button type="button" class="app-confirm-btn confirm">OK</button></div></div>`;
    overlay.querySelector('p').textContent = message;
    const close = () => overlay.remove();
    overlay.querySelector('.confirm').onclick = close;
    overlay.onclick = (e) => { if (e.target === overlay) close(); };
    document.body.appendChild(overlay);
}
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    updateInstallButton();
});
window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (pwaInstallBtn) pwaInstallBtn.style.display = 'none';
});
if (pwaInstallBtn) {
    pwaInstallBtn.addEventListener('click', async () => {
        if (deferredInstallPrompt) {
            deferredInstallPrompt.prompt();
            await deferredInstallPrompt.userChoice;
            deferredInstallPrompt = null;
            updateInstallButton();
            return;
        }
        showManualInstallInstructions();
    });
}
updateInstallButton();
// PWA: registrar SW, detectar mudança de versão (deploy) e atualizar cache
const localDevelopmentHost = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
if ('serviceWorker' in navigator && localDevelopmentHost) {
    navigator.serviceWorker.getRegistrations().then((registrations) => {
        registrations.forEach((registration) => registration.unregister());
    });
}
if (!localDevelopmentHost) {
    const SEEN_VERSION_KEY = 'superapp_seen_cache_version';
    const JUST_UPDATED_KEY = 'superapp_just_updated';
    let pendingWorker = null;
    let updateRequested = false;
    // Na primeira instalação o worker assume a página (clients.claim): isso não é atualização e não recarrega.
    const hadController = Boolean(navigator.serviceWorker?.controller);
    let latestCacheVersion = null;
    const banner = document.createElement('div');
    banner.className = 'pwa-update-banner hidden';
    banner.setAttribute('role', 'status');
    banner.innerHTML = '<div class="pwa-update-banner__text"><strong>Nova versão disponível</strong><span>Atualize para usar a versão mais recente do app.</span></div><button type="button">Atualizar agora</button>';
    document.body.appendChild(banner);

    function readSeenVersion() {
        try { return String(localStorage.getItem(SEEN_VERSION_KEY) || '').trim(); }
        catch (_err) { return ''; }
    }
    function writeSeenVersion(version) {
        try { localStorage.setItem(SEEN_VERSION_KEY, version); } catch (_err) { /* private mode */ }
    }
    function refreshPwaBadge() {
        try { superApp.refreshNotificationBadge(); } catch (_err) { /* app ainda inicializando */ }
    }

    try {
        if (sessionStorage.getItem(JUST_UPDATED_KEY) === '1') {
            sessionStorage.removeItem(JUST_UPDATED_KEY);
            showAppConfirmation('App atualizado.');
        }
    } catch (_err) { /* ignore */ }

    const btn = banner.querySelector('button');
    btn.addEventListener('click', () => {
        if (latestCacheVersion) writeSeenVersion(latestCacheVersion);
        try { sessionStorage.setItem(JUST_UPDATED_KEY, '1'); } catch (_err) { /* ignore */ }
        banner.classList.add('hidden');
        window._superappPwaUpdatePending = false;
        refreshPwaBadge();
        if (pendingWorker) {
            updateRequested = true;
            pendingWorker.postMessage({ type: 'SKIP_WAITING' });
        } else window.location.reload();
    });

    function showUpdateBanner(worker = null) {
        if (worker) pendingWorker = worker;
        if (!banner.classList.contains('hidden')) {
            refreshPwaBadge();
            return;
        }
        banner.classList.remove('hidden');
        window._superappPwaUpdatePending = true;
        refreshPwaBadge();
    }

    async function checkAppVersionUpdate() {
        try {
            const response = await fetch('/app-version.json', { cache: 'no-store' });
            if (!response.ok) return;
            const data = await response.json();
            const nextVersion = typeof data?.cacheVersion === 'string' ? data.cacheVersion.trim() : '';
            if (!nextVersion) return;
            latestCacheVersion = nextVersion;
            let seen = readSeenVersion();
            if (!seen) {
                // Quem já tinha SW ativo usava o app antes deste detector: força o aviso uma vez.
                if (navigator.serviceWorker?.controller) {
                    writeSeenVersion('__pending__');
                    seen = '__pending__';
                } else {
                    writeSeenVersion(nextVersion);
                    return;
                }
            }
            if (seen !== nextVersion) showUpdateBanner();
        } catch (_err) { /* ignora falhas transitórias */ }
    }

    checkAppVersionUpdate();
    setInterval(checkAppVersionUpdate, 15 * 1000);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkAppVersionUpdate();
    });
    window.addEventListener('pageshow', () => { checkAppVersionUpdate(); });
    window.addEventListener('focus', () => { checkAppVersionUpdate(); });

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((reg) => {
            const trackWorker = (worker) => {
                if (!worker) return;
                if (worker.state === 'installed' && navigator.serviceWorker.controller) {
                    showUpdateBanner(worker);
                }
                worker.addEventListener('statechange', () => {
                    if (worker.state === 'installed' && navigator.serviceWorker.controller) {
                        showUpdateBanner(worker);
                    }
                });
            };
            reg.update().catch(() => {});
            if (reg.waiting && navigator.serviceWorker.controller) showUpdateBanner(reg.waiting);
            trackWorker(reg.installing);
            reg.addEventListener('updatefound', () => trackWorker(reg.installing));
            setInterval(() => reg.update(), 15 * 1000);
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible') reg.update();
            });
        }).catch(() => {});
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (hadController || updateRequested) window.location.reload();
        });
    }
}
