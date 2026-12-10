/**
 * Repositório do Financeiro: toda tabela/view é filtrada por `user_id` do usuário da sessão.
 * O Financeiro é isolado por usuário inclusive para o admin (cada um vê só os próprios lançamentos).
 */
import { supabase } from '../supabase.js';
import { scopedRepository } from '../repository/ownedTable.js';

export const FINANCEIRO_OWNER_COLUMN = 'user_id';

export function financeiroRepository(context = {}, { client = supabase } = {}) {
  return scopedRepository(client, {
    actorId: context?.userId ? String(context.userId) : '',
    isAdmin: false,
    ownerColumn: FINANCEIRO_OWNER_COLUMN,
  });
}
