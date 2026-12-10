import fs from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

// O arquivo é script clássico do navegador: roda num contexto isolado, sem
// addEventListener, para só expor a API sem instalar os listeners.
const sandbox = {};
vm.runInNewContext(fs.readFileSync(new URL('../../components/error-reporter.js', import.meta.url), 'utf8'), sandbox);
const { createReporter, buildReport } = sandbox.SuperAppErrorReporter;

const ENV = { path: '/financeiro', userAgent: 'UA de teste', release: 'app-1.0.0-abc1234' };

function setup(start = 0) {
  let clock = start;
  const send = vi.fn();
  const reporter = createReporter({ send, now: () => clock, getEnv: () => ENV });
  return { reporter, send, advance: (ms) => { clock += ms; }, sent: () => send.mock.calls.map(([body]) => JSON.parse(body)) };
}

describe('error-reporter', () => {
  it('monta o corpo no contrato do /api/log', () => {
    const stack = Array.from({ length: 15 }, (_, i) => `at linha${i}`).join('\n');
    const report = buildReport({ message: 'x'.repeat(600), stack, line: 12.7, column: '3', source: 'error' }, ENV);
    expect(report.message).toHaveLength(500);
    expect(report.stack.split('\n')).toHaveLength(10);
    expect(report).toMatchObject({ source: 'error', url: '/financeiro', userAgent: 'UA de teste', line: 12, column: 3, release: 'app-1.0.0-abc1234' });
    expect(buildReport({ message: '   ' }, ENV)).toBeNull();
    expect(buildReport({ message: 'a', source: 'outro' }, ENV).source).toBe('manual');
  });

  it('converte window.onerror e unhandledrejection', () => {
    const { reporter, sent } = setup();
    const error = new Error('quebrou');
    reporter.onError({ message: 'Uncaught Error: quebrou', error, lineno: 10, colno: 5, target: undefined });
    reporter.onRejection({ reason: new TypeError('promessa falhou') });
    reporter.onRejection({ reason: { codigo: 42 } });
    const [first, second, third] = sent();
    expect(first).toMatchObject({ source: 'error', message: 'Uncaught Error: quebrou', line: 10, column: 5 });
    expect(first.stack).toContain('quebrou');
    expect(second).toMatchObject({ source: 'unhandledrejection', message: 'TypeError: promessa falhou' });
    expect(third.message).toBe('{"codigo":42}');
  });

  it('ignora erro de carregamento de recurso (img/script)', () => {
    const { reporter, send } = setup();
    expect(reporter.onError({ target: { tagName: 'IMG' } })).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it('não repete o mesmo erro e limita por minuto e por página', () => {
    const { reporter, send, advance } = setup();
    expect(reporter.report({ message: 'igual', source: 'error', line: 1 })).toBe(true);
    expect(reporter.report({ message: 'igual', source: 'error', line: 1 })).toBe(false);
    for (let i = 0; i < 10; i += 1) reporter.report({ message: `erro ${i}` });
    expect(send).toHaveBeenCalledTimes(5);
    advance(61000);
    for (let i = 10; i < 40; i += 1) { reporter.report({ message: `erro ${i}` }); advance(13000); }
    expect(send).toHaveBeenCalledTimes(20);
  });

  it('não propaga exceção do envio', () => {
    const reporter = createReporter({ send: () => { throw new Error('rede'); }, getEnv: () => ENV });
    expect(() => reporter.report({ message: 'x' })).not.toThrow();
  });
});
