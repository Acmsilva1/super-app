import { defineConfig } from 'vitest/config';

// Configuração própria dos testes: não herda o vite.config.js, cujo
// server.fs.deny bloqueia caminhos com "local" (no Windows, AppData\Local).
export default defineConfig({
  test: {
    pool: 'threads',
    include: ['tests/**/*.test.{js,mjs,cjs}'],
  },
});
