/**
 * Fachada do Financeiro para as rotas HTTP (api/financeiro.js, api/financeiro-analista.js).
 * Camadas: rota → validação (lib/financeiro/validation.js) → serviço (lib/financeiro/service.js)
 * → repositório com escopo de dono (lib/financeiro/repository.js).
 * Aqui só fica a adaptação de `req` para os dados que o serviço recebe.
 */
import { readBody } from './http.js';
import {
  obterFinanceiroMes,
  garantirDespesasFixasMes,
  materializeDespesasFixasMes,
  criarRegistro,
  atualizarRegistro,
  editarLancamentoPoupanca,
  removerRegistro,
} from './financeiro/service.js';

export { obterFinanceiroMes, garantirDespesasFixasMes, materializeDespesasFixasMes };

const getBody = (req) => readBody(req);

export async function criarRegistroFinanceiro(req, context = {}) {
  return criarRegistro(getBody(req), context);
}

export async function atualizarRegistroFinanceiro(req, context = {}) {
  return atualizarRegistro(getBody(req), context);
}

export async function editarPoupancaFinanceiro(req, context = {}) {
  return editarLancamentoPoupanca(getBody(req), context);
}

export async function removerRegistroFinanceiro(req, context = {}) {
  return removerRegistro({ body: getBody(req), query: req?.query || {} }, context);
}
