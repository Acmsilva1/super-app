import { json } from '../lib/http.js';

/** Login biométrico desativado — apenas e-mail/senha. */
export default async function handler(req, res) {
  return json(res, 410, { error: 'Login por biometria foi desativado. Use e-mail e senha.' });
}
