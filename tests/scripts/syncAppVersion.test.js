import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '../..');

describe('sync-app-version', () => {
  it('gera manifest alinhado ao package.json', () => {
    const outputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'superapp-version-'));
    fs.mkdirSync(path.join(outputRoot, 'lib'));
    for (const file of ['package.json', 'sw.js']) fs.copyFileSync(path.join(root,file),path.join(outputRoot,file));
    try {
    execFileSync(process.execPath, [path.join(root, 'scripts/sync-app-version.cjs')], {
      cwd: root,
      env: { ...process.env, GIT_COMMIT: 'abc1234deadbeef', APP_VERSION_OUTPUT_ROOT: outputRoot },
    });
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const manifest = JSON.parse(fs.readFileSync(path.join(outputRoot, 'app-version.json'), 'utf8'));
    const sw = fs.readFileSync(path.join(outputRoot, 'sw.js'), 'utf8');
    const lib = fs.readFileSync(path.join(outputRoot, 'lib/appVersion.js'), 'utf8');

    expect(manifest.semver).toBe(pkg.version);
    expect(manifest.display).toBe(`V.${pkg.version}`);
    expect(manifest.cacheVersion).toBe(`app-${pkg.version}-abc1234`);
    expect(sw).toContain(`const CACHE_VERSION = '${manifest.cacheVersion}';`);
    expect(lib).toContain(`APP_DISPLAY_VERSION = '${manifest.display}'`);
    } finally {
      if (path.dirname(path.resolve(outputRoot)) !== path.resolve(os.tmpdir()) || !path.basename(outputRoot).startsWith('superapp-version-')) throw new Error('Diretorio temporario invalido.');
      fs.rmSync(outputRoot, { recursive: true, force: true });
    }
  });
});

describe('sync-app-version --stamp-assets', () => {
  it('troca todos os ?v= de js/css pelo stamp do build e ignora vendor', async () => {
    const { stampAssetVersions } = await import('../../scripts/sync-app-version.cjs');
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'superapp-stamp-'));
    const write = (rel, text) => { fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true }); fs.writeFileSync(path.join(base, rel), text); };
    try {
      write('index.html', '<link href="/styles/a.css?v=2026-11-27-v4"><script src="/features/x.js?v=old-1"></script><a href="/foto.png?v=1">');
      write('features/saude/index.js', "import a from './b.js?v=2026-10-13-water-ml-v1';\nconst u = 'https://site/x?v=3';");
      write('features/treino/ensureStyles.js', "new URL('./styles.css?v=2026-12-02-treino-modal-v1', import.meta.url)");
      write('components/vendor/lib.js', "load('./dep.js?v=keep')");
      const changed = stampAssetVersions(base, 'app-1.2.3-abc1234').map((f) => f.split(path.sep).join('/')).sort();
      expect(changed).toEqual(['features/saude/index.js', 'features/treino/ensureStyles.js', 'index.html']);
      const html = fs.readFileSync(path.join(base, 'index.html'), 'utf8');
      expect(html).toContain('/styles/a.css?v=app-1.2.3-abc1234');
      expect(html).toContain('/features/x.js?v=app-1.2.3-abc1234');
      expect(html).toContain('/foto.png?v=1');
      expect(fs.readFileSync(path.join(base, 'features/saude/index.js'), 'utf8')).toContain("'./b.js?v=app-1.2.3-abc1234'");
      expect(fs.readFileSync(path.join(base, 'features/saude/index.js'), 'utf8')).toContain('https://site/x?v=3');
      expect(fs.readFileSync(path.join(base, 'components/vendor/lib.js'), 'utf8')).toContain('dep.js?v=keep');
      expect(() => stampAssetVersions(base, "x'; alert(1)")).toThrow();
    } finally {
      if (!path.basename(base).startsWith('superapp-stamp-')) throw new Error('Diretorio temporario invalido.');
      fs.rmSync(base, { recursive: true, force: true });
    }
  });

  it('build comum não altera os arquivos do front', () => {
    const before = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const outputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'superapp-version-'));
    fs.mkdirSync(path.join(outputRoot, 'lib'));
    for (const file of ['package.json', 'sw.js']) fs.copyFileSync(path.join(root, file), path.join(outputRoot, file));
    try {
      execFileSync(process.execPath, [path.join(root, 'scripts/sync-app-version.cjs')], { cwd: root, env: { ...process.env, GIT_COMMIT: 'abc1234', APP_VERSION_OUTPUT_ROOT: outputRoot } });
      expect(fs.readFileSync(path.join(root, 'index.html'), 'utf8')).toBe(before);
      expect(fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8')).toMatch(/sync-app-version\.cjs --stamp-assets/);
    } finally {
      if (!path.basename(outputRoot).startsWith('superapp-version-')) throw new Error('Diretorio temporario invalido.');
      fs.rmSync(outputRoot, { recursive: true, force: true });
    }
  });
});
