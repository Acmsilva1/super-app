// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { SuperApp } from '../../features/app/core.js';
import { SuperAppAuth } from '../../features/app/auth.js';

const method = (name) => SuperApp.prototype[name];
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

it('libera a abertura após os apps mesmo com todas as cargas secundárias pendentes', async () => {
  const apps = deferred(), secondary = deferred();
  vi.stubGlobal('history', {});
  vi.spyOn(SuperAppAuth, 'init').mockResolvedValue(true);
  const app = {
    loadData: method('loadData'), loadBackgroundData: method('loadBackgroundData'),
    loadApps: () => apps.promise, loadStatistics: () => secondary.promise,
    loadRoadmap: () => secondary.promise, setupAdminUsers: () => secondary.promise,
    setupEventListeners() {}, updateStatistics: vi.fn(), startNotificationCenter() {},
    restoreFinanceiroOperations() {}, loadAppVersionManifest: async () => {},
    ensureHomeVersionBadge() {}, dismissLaunchSplash: vi.fn(),
  };
  const opening = method('init').call(app);
  await Promise.resolve();
  expect(app.dismissLaunchSplash).not.toHaveBeenCalled();
  apps.resolve();
  await opening;
  expect(app.dismissLaunchSplash).toHaveBeenCalledOnce();
  expect(app.updateStatistics).toHaveBeenCalledOnce();
  secondary.resolve();
  await app.backgroundDataPromise;
  expect(app.updateStatistics).toHaveBeenCalledTimes(2);
});

it('trata falhas secundárias sem rejeição não capturada', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const updateStatistics = vi.fn();
  await expect(method('loadBackgroundData').call({
    loadStatistics: async () => { throw Error('estatísticas indisponíveis'); },
    loadRoadmap: () => { throw Error('roadmap indisponível'); },
    setupAdminUsers: async () => {}, updateStatistics,
  })).resolves.toBeUndefined();
  expect(warn).toHaveBeenCalledTimes(2);
  expect(updateStatistics).not.toHaveBeenCalled();
});

it('libera a splash imediatamente e só aguarda a transição para remover o elemento', () => {
  vi.useFakeTimers();
  const splash = { dataset: {}, querySelector: () => ({}), classList: { add: vi.fn() }, remove: vi.fn() };
  vi.stubGlobal('document', { getElementById: () => splash });
  vi.stubGlobal('window', { setTimeout });
  method('dismissLaunchSplash').call({});
  expect(splash.classList.add).toHaveBeenCalledWith('is-complete', 'is-ready');
  expect(splash.remove).not.toHaveBeenCalled();
  vi.advanceTimersByTime(360);
  expect(splash.remove).toHaveBeenCalledOnce();
});
