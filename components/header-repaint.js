/** Força repintura do cabeçalho principal em retomada de aba, rotação e troca de classe do body (corrige artefato de renderização em alguns navegadores). */
(function () {
    var header = document.querySelector('body > header.site-header');
    if (!header) return;
    var pending = 0;
    function repaintHeader() {
        if (document.visibilityState === 'hidden') return;
        header.style.display = 'none';
        void header.offsetHeight;
        header.style.display = '';
        void header.offsetHeight;
    }
    function scheduleRepaint() {
        if (pending) cancelAnimationFrame(pending);
        pending = requestAnimationFrame(function () {
            pending = requestAnimationFrame(function () {
                pending = 0;
                repaintHeader();
            });
        });
    }
    function burst() {
        scheduleRepaint();
        [150, 450, 1000, 2000].forEach(function (delay) {
            window.setTimeout(scheduleRepaint, delay);
        });
    }
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') burst();
    });
    window.addEventListener('pageshow', burst);
    window.addEventListener('focus', scheduleRepaint);
    window.addEventListener('resize', scheduleRepaint);
    window.addEventListener('orientationchange', burst);
    window.addEventListener('load', burst);
    document.addEventListener('DOMContentLoaded', burst);
    new MutationObserver(function () { scheduleRepaint(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    var splash = document.getElementById('appLaunchSplash');
    if (splash) {
        new MutationObserver(function (records, observer) {
            if (!document.body.contains(splash)) { observer.disconnect(); burst(); }
        }).observe(document.body, { childList: true });
    }
})();
