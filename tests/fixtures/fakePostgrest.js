/**
 * Cliente PostgREST em memória para testes de isolamento entre usuários.
 * Implementa o subconjunto de filtros usado pelos serviços; a ordem dos filtros não importa,
 * como no PostgREST real.
 */
export function createFakePostgrest(seed = {}) {
  const tables = new Map(Object.entries(seed).map(([name, rows]) => [name, rows.map((row) => ({ ...row }))]));
  let nextId = 1000;
  const calls = [];

  function rowsOf(name) {
    if (!tables.has(name)) tables.set(name, []);
    return tables.get(name);
  }

  function builder(table, op, payload) {
    const filters = [];
    let returning = op === 'select';
    let single = null;
    let limitN = null;
    const order = [];
    const q = {
      eq(col, val) { filters.push((r) => String(r[col]) === String(val)); return q; },
      neq(col, val) { filters.push((r) => String(r[col]) !== String(val)); return q; },
      in(col, vals) { const set = new Set(vals.map(String)); filters.push((r) => set.has(String(r[col]))); return q; },
      gt(col, val) { filters.push((r) => r[col] > val); return q; },
      gte(col, val) { filters.push((r) => r[col] >= val); return q; },
      lt(col, val) { filters.push((r) => r[col] < val); return q; },
      lte(col, val) { filters.push((r) => r[col] <= val); return q; },
      is(col, val) { filters.push((r) => (r[col] ?? null) === val); return q; },
      not(col, opr, val) { filters.push((r) => !((r[col] ?? null) === val)); return q; },
      or(expr) {
        const parts = String(expr).split(',').map((part) => {
          const [col, opr, ...rest] = part.split('.');
          const val = rest.join('.');
          if (opr === 'is' && val === 'null') return (r) => (r[col] ?? null) === null;
          if (opr === 'eq') return (r) => String(r[col]) === val;
          return () => true;
        });
        filters.push((r) => parts.some((f) => f(r)));
        return q;
      },
      order(col, opts = {}) { order.push([col, opts.ascending !== false]); return q; },
      limit(n) { limitN = n; return q; },
      range(from, to) { limitN = to - from + 1; return q; },
      abortSignal() { return q; },
      select() { returning = true; return q; },
      single() { single = 'single'; return q; },
      maybeSingle() { single = 'maybe'; return q; },
      then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); },
    };
    function run() {
      calls.push({ table, op, payload });
      const all = rowsOf(table);
      let matched = all.filter((r) => filters.every((f) => f(r)));
      if (op === 'insert' || op === 'upsert') {
        const list = (Array.isArray(payload) ? payload : [payload]).map((row) => ({ id: row.id ?? nextId++, created_at: row.created_at || '2026-12-01T12:00:00.000Z', ...row }));
        all.push(...list);
        matched = list;
      } else if (op === 'update') {
        for (const r of matched) Object.assign(r, payload);
      } else if (op === 'delete') {
        tables.set(table, all.filter((r) => !matched.includes(r)));
      }
      for (const [col, asc] of order.reverse()) matched = [...matched].sort((a, b) => (a[col] > b[col] ? 1 : -1) * (asc ? 1 : -1));
      if (limitN != null) matched = matched.slice(0, limitN);
      const data = returning || op === 'select' ? matched.map((r) => ({ ...r })) : null;
      if (single === 'single') return data?.length === 1 ? { data: data[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } };
      if (single === 'maybe') return { data: data?.[0] || null, error: null };
      return { data, error: null };
    }
    return q;
  }

  const client = {
    from(table) {
      return {
        select: () => builder(table, 'select'),
        update: (payload) => builder(table, 'update', payload),
        delete: () => builder(table, 'delete'),
        insert: (payload) => builder(table, 'insert', payload),
        upsert: (payload) => builder(table, 'upsert', payload),
      };
    },
    rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'rpc indisponivel no fake' } }),
  };
  return { client, tables, calls, rows: rowsOf };
}
