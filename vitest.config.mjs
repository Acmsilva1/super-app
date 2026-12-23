import { defineConfig } from 'vitest/config';

// Configuração própria dos testes: não herda o vite.config.js, cujo
// server.fs.deny bloqueia caminhos com "local" (no Windows, AppData\Local).
// Usa pool "forks" (processos isolados) em vez de "threads" para evitar
// corrupção de heap nativo (SIGABRT 134 / SIGILL 132) no Node 24 Linux com
// múltiplos workers carregando WASM (@electric-sql/pglite) no mesmo processo.
export default defineConfig({
  test: {
    pool: 'forks',
    maxWorkers: process.env.CI ? 2 : undefined,
    include: ['tests/**/*.test.{js,mjs,cjs}'],
  },
});
