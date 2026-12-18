import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../../server.js';
import { CONTENT_SECURITY_POLICY } from '../../lib/securityHeaders.js';

const root = path.resolve(import.meta.dirname, '../..');
let dist;
let app;
const previous = { dist: process.env.SUPERAPP_DIST_DIR, source: process.env.SERVE_SOURCE };

beforeAll(() => {
  dist = mkdtempSync(path.join(tmpdir(), 'superapp-dist-'));
  // Build real do front: é o que o Dockerfile gera e o servidor entrega em produção.
  execFileSync(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', dist, '--emptyOutDir'], { cwd: root, stdio: 'pipe' });
  process.env.SUPERAPP_DIST_DIR = dist;
  delete process.env.SERVE_SOURCE;
  app = createApp();
}, 120000);

afterAll(() => {
  if (previous.dist === undefined) delete process.env.SUPERAPP_DIST_DIR; else process.env.SUPERAPP_DIST_DIR = previous.dist;
  if (previous.source === undefined) delete process.env.SERVE_SOURCE; else process.env.SERVE_SOURCE = previous.source;
  rmSync(dist, { recursive: true, force: true });
});

describe('build do front (dist)', () => {
  it('não tem script inline e referencia os pacotes com hash em /assets', () => {
    const html = readFileSync(path.join(dist, 'index.html'), 'utf8');
    const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(([, attrs, body]) => !/\bsrc=/.test(attrs) && body.trim());
    expect(inline).toEqual([]);
    expect(html).toMatch(/<script type="module"[^>]*src="\/assets\/[\w.-]+-[A-Za-z0-9_-]{8}\.js"/);
    expect(html).toMatch(/<link rel="stylesheet"[^>]*href="\/assets\/[\w.-]+-[A-Za-z0-9_-]{8}\.css"/);
    expect(readdirSync(path.join(dist, 'assets')).filter((name) => /-[A-Za-z0-9_-]{8}\.js$/.test(name)).length).toBeGreaterThan(1);
  });

  it('mantém URLs estáveis para o que não pode mudar (manifest, ícones)', () => {
    const html = readFileSync(path.join(dist, 'index.html'), 'utf8');
    expect(html).toContain('href="/manifest.json"');
    expect(html).toContain('href="/icon-192.png"');
    expect(readdirSync(path.join(dist, 'assets')).some((name) => /^manifest-/.test(name) || /^icon-/.test(name))).toBe(false);
  });

  it('a CSP não precisa de hash de script inline', () => {
    expect(CONTENT_SECURITY_POLICY).toContain("script-src 'self';");
    expect(CONTENT_SECURITY_POLICY).not.toContain('sha256-');
  });

  it('o servidor entrega o dist em / e os pacotes como imutáveis por um ano', async () => {
    const page = await request(app).get('/');
    expect(page.status).toBe(200);
    expect(page.headers['cache-control']).toContain('no-store');
    expect(page.text).toContain('/assets/');
    expect(page.text).not.toContain('/features/app/main.js');
    const script = /src="(\/assets\/[^"]+\.js)"/.exec(page.text)[1];
    const asset = await request(app).get(script);
    expect(asset.status).toBe(200);
    expect(asset.headers['cache-control']).toMatch(/max-age=31536000/);
    expect(asset.headers['cache-control']).toContain('immutable');
    expect((await request(app).get('/assets/nao-existe-abcd1234.js')).status).toBe(404);
  });

  it('SERVE_SOURCE=true volta a servir o código-fonte sem build', async () => {
    process.env.SERVE_SOURCE = 'true';
    const source = await request(createApp()).get('/');
    delete process.env.SERVE_SOURCE;
    expect(source.text).toContain('/features/app/main.js');
    expect(source.text).not.toContain('/assets/');
  });
});

describe('PWA em /index.html (start_url do manifest)', () => {
  it('com build, /index.html entrega o dist igual a /, sem o código-fonte com imports nus', async () => {
    const manifest = JSON.parse(readFileSync(path.join(root, 'manifest.json'), 'utf8'));
    expect(manifest.start_url).toBe('/index.html');
    const rootPage = await request(app).get('/');
    const page = await request(app).get('/index.html');
    expect(page.status).toBe(200);
    expect(page.headers['cache-control']).toContain('no-store');
    expect(page.text).toBe(rootPage.text);
    expect(page.text).toContain('/assets/');
    expect(page.text).not.toContain('/features/app/main.js');
  });

  it('SERVE_SOURCE=true mantém o código-fonte em /index.html', async () => {
    process.env.SERVE_SOURCE = 'true';
    const page = await request(createApp()).get('/index.html');
    delete process.env.SERVE_SOURCE;
    expect(page.status).toBe(200);
    expect(page.text).toContain('/features/app/main.js');
  });
});
