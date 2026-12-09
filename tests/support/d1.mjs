// Minimal D1 binding over node:sqlite, enough for Drizzle's D1 driver and
// d1.prepare().bind().run()/all()/first() plus d1.batch() in domain code.
export function d1From(db) {
  const statement = (sql, params = []) => ({
    bind: (...values) => statement(sql, values),
    all: async () => ({
      results: db.prepare(sql).all(...params),
      success: true,
      meta: {},
    }),
    raw: async () => {
      const prepared = db.prepare(sql);
      if (prepared.setReturnArrays) {
        prepared.setReturnArrays(true);
        return prepared.all(...params);
      }
      // shortcut: Node < 22.16 has no array rows, so columns with the same
      // name collapse; fine for the single-table queries tested here.
      return prepared.all(...params).map((row) => Object.values(row));
    },
    first: async (column) => {
      const row = db.prepare(sql).get(...params) ?? null;
      return column ? (row?.[column] ?? null) : row;
    },
    run: async () => {
      const prepared = db.prepare(sql);
      if (/\breturning\b/i.test(sql))
        return { results: prepared.all(...params), success: true, meta: {} };
      const result = prepared.run(...params);
      return {
        results: [],
        success: true,
        meta: {
          changes: Number(result.changes),
          last_row_id: Number(result.lastInsertRowid),
        },
      };
    },
  });
  return {
    prepare: (sql) => statement(sql),
    // Like D1: all statements in one transaction, rolled back on error.
    batch: async (statements) => {
      db.exec("BEGIN");
      try {
        const results = [];
        for (const item of statements) results.push(await item.run());
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
