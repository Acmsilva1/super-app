/**
 * Encaminha `npm run doc:*` para o doc-cli do repositório de documentação,
 * sem caminho absoluto fixo de uma máquina.
 *
 * Ordem de busca:
 *   1. variável DOC_CLI_PATH (caminho do doc-cli.cjs);
 *   2. ../documentacao/scripts/doc-cli.cjs (pasta irmã deste repositório).
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function resolveDocCli({ env = process.env, repoRoot = path.join(__dirname, '..'), exists = fs.existsSync } = {}) {
  const candidates = [];
  if (env.DOC_CLI_PATH) candidates.push(path.resolve(env.DOC_CLI_PATH));
  candidates.push(path.resolve(repoRoot, '..', 'documentacao', 'scripts', 'doc-cli.cjs'));
  return { found: candidates.find((file) => exists(file)) || null, candidates };
}

function main(argv) {
  const { found, candidates } = resolveDocCli();
  if (!found) {
    console.error(`doc-cli não encontrado. Defina DOC_CLI_PATH ou clone o repositório "documentacao" ao lado deste.\nProcurado em:\n  ${candidates.join('\n  ')}`);
    return 1;
  }
  const result = spawnSync(process.execPath, [found, ...argv], { stdio: 'inherit' });
  return result.status ?? 1;
}

module.exports = { resolveDocCli };
if (require.main === module) process.exitCode = main(process.argv.slice(2));
