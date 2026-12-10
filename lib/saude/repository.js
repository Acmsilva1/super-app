/**
 * Saúde, camada de repositório. O cliente do banco é carregado sob demanda (o modo offline
 * não exige variáveis do Supabase) e toda tabela com dono passa por ownedTable:
 * - owned(tabela, ator, { isAdmin }) filtra por created_by; admin só vê tudo quando a regra permite;
 * - ownedOrShared(...) inclui também linhas sem dono (dietas-modelo compartilhadas);
 * - catalog(tabela) só abre o catálogo compartilhado (alimentos e tabela nutricional);
 * - parentLookup(tabela) só serve para descobrir o perfil de uma medição antes da checagem de dono.
 */
import { ownedTable, normalizeScope } from '../repository/ownedTable.js';
import {
  TABELA_ALIMENTOS,
  TABELA_NUTRICIONAL,
  TABELA_PERFIL_MEDIDAS,
} from './constants.js';

export const SAUDE_OWNER_COLUMN = 'created_by';
const CATALOG_TABLES = new Set([TABELA_ALIMENTOS, TABELA_NUTRICIONAL]);
const PARENT_LOOKUP_TABLES = new Set([TABELA_PERFIL_MEDIDAS]);

let clientOverride = null;

/** Apenas para testes. */
export function setSaudeClientForTests(client) {
  clientOverride = client;
}

async function loadClient() {
  if (clientOverride) return clientOverride;
  const { supabase } = await import('../supabase.js');
  return supabase;
}

export function createSaudeRepository(client) {
  return {
    owned(table, actorId, { isAdmin = false } = {}) {
      return ownedTable(client, table, { actorId, isAdmin, ownerColumn: SAUDE_OWNER_COLUMN });
    },
    ownedOrShared(table, actorId, { isAdmin = false } = {}) {
      const scope = normalizeScope({ actorId, isAdmin, ownerColumn: SAUDE_OWNER_COLUMN });
      return {
        select(columns = '*') {
          const query = client.from(table).select(columns);
          if (scope.isAdmin) return query;
          return query.or(`${SAUDE_OWNER_COLUMN}.is.null,${SAUDE_OWNER_COLUMN}.eq.${scope.actorId}`);
        },
      };
    },
    catalog(table) {
      if (!CATALOG_TABLES.has(table)) throw new Error(`saude_catalog_table_not_allowed:${table}`);
      return client.from(table);
    },
    parentLookup(table) {
      if (!PARENT_LOOKUP_TABLES.has(table)) throw new Error(`saude_parent_lookup_not_allowed:${table}`);
      return { select: (columns) => client.from(table).select(columns) };
    },
    rpc(fn, args) {
      return client.rpc(fn, args);
    },
    getAuthUserById(id) {
      return client.auth.admin.getUserById(id);
    },
  };
}

export async function saudeDb() {
  return createSaudeRepository(await loadClient());
}
