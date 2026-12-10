/**
 * Camada de repositório com escopo de dono obrigatório.
 *
 * O cliente do banco usa a chave de serviço (ignora RLS), então o isolamento entre usuários
 * depende do código. Aqui o filtro de dono é aplicado na própria construção da consulta:
 * - select/update/delete já saem com `.eq(ownerColumn, actorId)` (exceto admin, quando permitido);
 * - insert/upsert sempre gravam o dono do ator (usuário comum não consegue gravar em nome de outro);
 * - update de usuário comum nunca troca o dono do registro.
 * Sem ator válido, nada é montado (falha fechada com `scope_actor_required`).
 */
import { scopeOwnedQuery } from '../scopedOwnership.js';

export class ScopeError extends Error {
  constructor(message = 'scope_actor_required') {
    super(message);
    this.name = 'ScopeError';
  }
}

export function normalizeScope(scope = {}) {
  const actorId = typeof scope.actorId === 'string' ? scope.actorId.trim() : '';
  if (!actorId) throw new ScopeError();
  return {
    actorId,
    isAdmin: scope.isAdmin === true,
    ownerColumn: scope.ownerColumn || 'created_by',
  };
}

function stampOwner(values, { actorId, isAdmin, ownerColumn }) {
  const stampOne = (row) => {
    if (!row || typeof row !== 'object') return row;
    if (isAdmin && typeof row[ownerColumn] === 'string' && row[ownerColumn]) return row;
    return { ...row, [ownerColumn]: actorId };
  };
  return Array.isArray(values) ? values.map(stampOne) : stampOne(values);
}

function stripOwner(values, { isAdmin, ownerColumn }) {
  if (isAdmin || !values || typeof values !== 'object' || Array.isArray(values)) return values;
  if (!Object.hasOwn(values, ownerColumn)) return values;
  const { [ownerColumn]: _ignored, ...rest } = values;
  return rest;
}

/** Tabela com dono: toda operação sai filtrada/carimbada pelo ator do escopo. */
export function ownedTable(client, table, scope) {
  const s = normalizeScope(scope);
  if (!client || typeof client.from !== 'function') throw new Error('repository_client_required');
  const scoped = (query) => scopeOwnedQuery(query, s.actorId, s.isAdmin, s.ownerColumn);
  return {
    table,
    scope: s,
    select(columns = '*', options) {
      return scoped(options === undefined ? client.from(table).select(columns) : client.from(table).select(columns, options));
    },
    update(values, options) {
      const clean = stripOwner(values, s);
      return scoped(options === undefined ? client.from(table).update(clean) : client.from(table).update(clean, options));
    },
    delete(options) {
      return scoped(options === undefined ? client.from(table).delete() : client.from(table).delete(options));
    },
    insert(values, options) {
      const rows = stampOwner(values, s);
      return options === undefined ? client.from(table).insert(rows) : client.from(table).insert(rows, options);
    },
    upsert(values, options) {
      const rows = stampOwner(values, s);
      return options === undefined ? client.from(table).upsert(rows) : client.from(table).upsert(rows, options);
    },
  };
}

/**
 * Repositório por requisição: `from(tabela)` devolve sempre a versão com escopo.
 * `rpc` só repassa funções do banco que já recebem o dono explicitamente (p_user_id/p_owner).
 */
export function scopedRepository(client, scope) {
  const s = normalizeScope(scope);
  return {
    scope: s,
    from(table, overrides = {}) {
      return ownedTable(client, table, { ...s, ...overrides });
    },
    rpc(fn, args, options) {
      return options === undefined ? client.rpc(fn, args) : client.rpc(fn, args, options);
    },
  };
}
