import fs from 'node:fs';
import path from 'node:path';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {describe,it,expect} from 'vitest';
import {CONTENT_SECURITY_POLICY} from '../../lib/securityHeaders.js';
import request from 'supertest';
import {createApp} from '../../server.js';
describe('Carregamento da API e shell',()=>{
  it('mantém auxiliares fora de api e rotas consolidadas no servidor',()=>{
    expect(fs.existsSync('api/financeiro-simulador.js')).toBe(false);
    expect(fs.existsSync('api/_financeiroShared.js')).toBe(false);
    const server=fs.readFileSync('server.js','utf8');
    expect(server).toContain("requestedEndpoint === 'financeiro-simulador' ? 'financeiro'");
    expect(server).toContain("new Set(['auth-config', 'statistics', 'roadmap', 'cron-treinar-modelo'])");
  });
  it('todos os modulos API carregam em processo isolado sem chamar handlers',()=>{
    const script="import fs from 'node:fs';import {pathToFileURL} from 'node:url';const files=fs.readdirSync('api',{recursive:true}).filter(f=>f.endsWith('.js'));for(const file of files)await import(pathToFileURL(process.cwd()+'/api/'+file));console.log(files.length);";
    const result=execFileSync(process.execPath,['--input-type=module','-e',script],{cwd:process.cwd(),env:{...process.env,OFFLINE_DEV:'true',NODE_ENV:'test'},encoding:'utf8'});
    expect(Number(result.trim())).toBe(fs.readdirSync('api', { recursive: true }).filter(f => f.endsWith('.js')).length);
  });
  it('index.html não tem script inline e todo o JS do app tem sintaxe válida',async()=>{
    const html=fs.readFileSync('index.html','utf8');
    expect([...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].filter(m=>m[1].trim())).toEqual([]);
    const files=[...fs.readdirSync('features/app').map(f=>path.join('features/app',f)),...['error-reporter','launch-mark','header-repaint'].map(n=>`components/${n}.js`)];
    expect(files.length).toBeGreaterThan(10);
    await Promise.all(files.map(file=>promisify(execFile)(process.execPath,['--check',file])));
  },60000);
  it('servidor entrega a CSP sem hashes (nenhum script inline) e demais headers de segurança',async()=>{
    const app=createApp();
    for(const route of ['/','/sw.js','/manifest.json']){
      const res=await request(app).get(route);
      expect(res.status).toBe(200);
      expect(res.headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(res.headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=()');
    }
    expect(CONTENT_SECURITY_POLICY).toMatch(/script-src 'self'(?: 'sha256-[^']+')*;/);
    expect(CONTENT_SECURITY_POLICY).not.toContain("'unsafe-inline'; script-src-attr");
    const scriptSrc=CONTENT_SECURITY_POLICY.split(';').find(part=>part.trim().startsWith('script-src '));
    expect(scriptSrc).not.toContain('unsafe-inline');
    expect(scriptSrc).not.toContain('sha256-');
  });
  it('servidor mantém cache e content-type do PWA',async()=>{
    const app=createApp();
    for(const route of ['/','/index.html','/sw.js','/app-version.json'])expect((await request(app).get(route)).headers['cache-control']).toBe('no-cache, no-store, must-revalidate');
    expect((await request(app).get('/sw.js')).headers['content-type']).toContain('application/javascript');
    expect((await request(app).get('/manifest.json')).headers['content-type']).toContain('application/manifest+json');
    for(const icon of ['/icon-192.png','/icon-512.png'])expect((await request(app).get(icon)).headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });
});
