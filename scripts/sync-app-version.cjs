/**
 * Fonte única: package.json "version".
 * Gera app-version.json, lib/appVersion.js e atualiza CACHE_VERSION em sw.js.
 *
 * No deploy, GIT_COMMIT diferencia builds com o mesmo semver.
 * Local: timestamp do sync.
 *
 * Com --stamp-assets (usado só no build da imagem Docker), troca todos os
 * `arquivo.js?v=...` / `arquivo.css?v=...` do front pelo stamp do build, para
 * o cache do navegador virar a cada deploy sem editar as strings à mão.
 */
const fs = require('node:fs');
const path = require('node:path');

const ASSET_VERSION_RE = /(\.(?:m?js|css)\?v=)[A-Za-z0-9._-]+/g;
const STAMP_DIRS = ['features', 'components', 'styles'];
const STAMP_EXT = /\.(?:m?js|css|html)$/;

function listStampTargets(baseDir) {
  const files = [path.join(baseDir, 'index.html')];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'vendor' && entry.name !== 'node_modules') walk(full);
      } else if (STAMP_EXT.test(entry.name)) files.push(full);
    }
  };
  STAMP_DIRS.forEach((dir) => walk(path.join(baseDir, dir)));
  return files.filter((file) => fs.existsSync(file));
}

/** Reescreve os sufixos ?v= dos assets com `stamp`. Retorna os arquivos alterados. */
function stampAssetVersions(baseDir, stamp) {
  if (!/^[A-Za-z0-9._-]+$/.test(String(stamp))) throw new Error(`stamp inválido: ${stamp}`);
  const changed = [];
  for (const file of listStampTargets(baseDir)) {
    const before = fs.readFileSync(file, 'utf8');
    const after = before.replace(ASSET_VERSION_RE, `$1${stamp}`);
    if (after !== before) {
      fs.writeFileSync(file, after, 'utf8');
      changed.push(path.relative(baseDir, file));
    }
  }
  return changed;
}

function main() {
  const root = path.resolve(process.env.APP_VERSION_OUTPUT_ROOT || path.join(__dirname, '..'));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const semver = String(pkg.version || '0.0.0').trim();
  const shortSha = String(process.env.GIT_COMMIT || '').slice(0, 7);
  const buildStamp = shortSha || new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const cacheVersion = `app-${semver}-${buildStamp}`;
  const displayVersion = `V.${semver}`;

  const manifest = {
    semver,
    display: displayVersion,
    cacheVersion,
    generatedAt: new Date().toISOString(),
  };

  fs.writeFileSync(path.join(root, 'app-version.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  const libContent = `/** Gerado por scripts/sync-app-version.cjs — não editar manualmente. */
export const APP_SEMVER = '${semver}';
export const APP_DISPLAY_VERSION = '${displayVersion}';
export const APP_CACHE_VERSION = '${cacheVersion}';
`;

  fs.writeFileSync(path.join(root, 'lib', 'appVersion.js'), libContent, 'utf8');

  const swPath = path.join(root, 'sw.js');
  let sw = fs.readFileSync(swPath, 'utf8');
  if (!/const CACHE_VERSION = '[^']+';/.test(sw)) {
    console.error('sync-app-version: CACHE_VERSION não encontrado em sw.js');
    process.exit(1);
  }
  sw = sw.replace(/const CACHE_VERSION = '[^']+';/, `const CACHE_VERSION = '${cacheVersion}';`);
  fs.writeFileSync(swPath, sw, 'utf8');

  console.log(`[sync-app-version] ${displayVersion} (cache: ${cacheVersion})`);

  if (process.argv.includes('--stamp-assets')) {
    const changed = stampAssetVersions(root, cacheVersion);
    console.log(`[sync-app-version] ?v= carimbado em ${changed.length} arquivo(s)`);
  }
}

module.exports = { stampAssetVersions, ASSET_VERSION_RE };
if (require.main === module) main();
