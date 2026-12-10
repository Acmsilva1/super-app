import path from 'node:path';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { resolveDocCli } = require('../../scripts/doc-cli.cjs');
const root = path.resolve(import.meta.dirname, '../..');

describe('scripts doc:*', () => {
  it('não usam caminho absoluto de uma máquina', () => {
    const { scripts } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const docScripts = Object.entries(scripts).filter(([name]) => name.startsWith('doc:'));
    expect(docScripts.length).toBeGreaterThan(0);
    for (const [, command] of docScripts) {
      expect(command).toMatch(/^node scripts\/doc-cli\.cjs \w+$/);
      expect(command).not.toMatch(/[A-Za-z]:[\\/]/);
    }
  });

  it('prefere DOC_CLI_PATH e cai para a pasta irmã "documentacao"', () => {
    const repoRoot = path.resolve('/repos/super-app');
    const custom = path.resolve('/outro/doc-cli.cjs');
    const sibling = path.resolve('/repos/documentacao/scripts/doc-cli.cjs');
    expect(resolveDocCli({ env: { DOC_CLI_PATH: custom }, repoRoot, exists: () => true }).found).toBe(custom);
    expect(resolveDocCli({ env: {}, repoRoot, exists: (f) => f === sibling }).found).toBe(sibling);
    const missing = resolveDocCli({ env: {}, repoRoot, exists: () => false });
    expect(missing.found).toBeNull();
    expect(missing.candidates).toEqual([sibling]);
  });
});
