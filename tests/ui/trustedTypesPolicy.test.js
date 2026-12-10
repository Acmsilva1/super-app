// @vitest-environment jsdom
import { expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/** Executa components/security-dom.js e devolve a política "default" que ele registra. */
function loadPolicy() {
  let policy;
  window.DOMPurify = { isSupported: true, sanitize: (value) => String(value), addHook() {} };
  window.trustedTypes = { createPolicy: (name, rules) => { policy = { name, ...rules }; return policy; } };
  const code = fs.readFileSync(path.resolve(import.meta.dirname, '../../components/security-dom.js'), 'utf8');
  new Function(code)();
  return policy;
}

it('a política de Trusted Types deixa registrar /sw.js e continua barrando outros scripts', () => {
  const policy = loadPolicy();
  expect(policy.name).toBe('default');
  expect(policy.createScriptURL('/sw.js')).toBe(`${location.origin}/sw.js`);
  expect(policy.createScriptURL('/features/app/main.js')).toContain('/features/app/main.js');
  for (const bad of ['/sw.js?x=1', '/sw.js#a', '/outro.js', '/api/sw.js', 'https://evil.example/sw.js', '//evil.example/sw.js']) {
    expect(() => policy.createScriptURL(bad), bad).toThrow('Origem de script não autorizada.');
  }
});
