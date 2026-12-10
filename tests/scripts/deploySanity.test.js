import fs from 'node:fs';
import { expect, it } from 'vitest';

// deploy/deploy-super-app.sh aborta o deploy se o index.html não citar restoreSession
// ou citar marcadores removidos (forgotPasswordBtn, biometria, TTL local).
it('index.html passa nas checagens de sanidade do deploy-super-app', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  expect(html).toContain('restoreSession');
  for (const banned of ['forgotPasswordBtn', 'requireBiometricAfterPassword', 'SESSION_TTL_MS']) expect(html).not.toContain(banned);
  expect(fs.existsSync('features/auth/biometric.js')).toBe(false);
  expect(fs.readFileSync('features/app/auth.js', 'utf8')).toMatch(/async restoreSession\(\)/);
});
