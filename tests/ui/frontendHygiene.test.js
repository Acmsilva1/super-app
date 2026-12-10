import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTENT_SECURITY_POLICY } from '../../lib/securityHeaders.js';

const root = path.resolve(import.meta.dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n?/g, '\n');
const indexHtml = read('index.html');

describe('higiene do front', () => {
  it('Motion vem do próprio servidor, sem CDN jsdelivr na CSP', () => {
    expect(indexHtml).toContain('<script defer src="/components/vendor/motion.js"></script>');
    expect(indexHtml).not.toContain('cdn.jsdelivr.net');
    expect(CONTENT_SECURITY_POLICY).not.toContain('jsdelivr');
    expect(read('components/vendor/motion.js')).toContain('Motion');
    expect(fs.existsSync(path.join(root, 'components/vendor/MOTION-LICENSE'))).toBe(true);
  });

  it('index.html não tem <script type="module"> inline (check-xss e hashes da CSP)', () => {
    const inlineModules = [...indexHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
      .filter(([, attrs, body]) => /type=["']module["']/.test(attrs) && !/\bsrc=/.test(attrs) && body.trim());
    expect(inlineModules).toEqual([]);
    expect(indexHtml).toContain('src="/features/financeiro/pendenciaMesGlobal.js');
  });

  it('reporter de erros carrega antes do app e só usa a própria origem', () => {
    const reporterAt = indexHtml.indexOf('<script src="/components/error-reporter.js"></script>');
    expect(reporterAt).toBeGreaterThan(-1);
    expect(reporterAt).toBeLessThan(indexHtml.indexOf('<script src="/components/vendor/dompurify.min.js"></script>'));
    expect(read('components/error-reporter.js')).toContain("const ENDPOINT = '/api/log'");
    expect(CONTENT_SECURITY_POLICY).toMatch(/connect-src 'self'/);
  });

  it('cabeçalho e menu principais usam classe própria, sem seletor global de tag', () => {
    expect(indexHtml).toMatch(/<header class="site-header">/);
    expect(indexHtml).toMatch(/<nav class="site-nav">/);
    const css = indexHtml.slice(0, indexHtml.indexOf('</style>'));
    expect(css).not.toMatch(/^\s*(header|nav)\s*[{,]/m);
    expect(css).not.toMatch(/^\s*nav a\b/m);
  });

  it('alvos de toque de 44px só em ponteiro grosso', () => {
    const css = read('styles/bank-theme.css');
    const block = css.slice(css.indexOf('@media (pointer: coarse)'));
    expect(block).toMatch(/\.fin-icon-btn::after,[\s\S]*width: max\(100%, 44px\);[\s\S]*height: max\(100%, 44px\);/);
    expect(css).toMatch(/\.fin-icon-btn \{\n\s+width: 2rem;\n\s+height: 2rem;/);
  });

  it('arquivos soltos da raiz ficam em docs/', () => {
    for (const file of ['delete_analista.sql', 'robo.md', 'plano_migracao_calculos_financeiro_postgres.md', 'protocolo_detox_7_dias_perder_peso.md', 'tabela_nutricional_completa_protocolo_detox.xlsx']) {
      expect(fs.existsSync(path.join(root, file))).toBe(false);
    }
    expect(fs.existsSync(path.join(root, 'docs/sql-legado/delete_analista.sql'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'docs/referencias/protocolo_detox_7_dias_perder_peso.md'))).toBe(true);
  });
});
