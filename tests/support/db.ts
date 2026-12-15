import pg from "pg";

// Same number handling as the app (lib/db.ts)
pg.types.setTypeParser(1700, Number);
pg.types.setTypeParser(20, Number);

// Direct access to the test database (a throwaway one made by scripts/test.mjs).
let pool: pg.Pool | null = null;
export const db = () => (pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 }));
export async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  return (await db().query(sql, params)).rows as T[];
}

/** Polls until the query returns rows (beacons and server actions land a moment later). */
export async function waitForRows<T = Record<string, unknown>>(sql: string, params: unknown[] = [], min = 1, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const rows = await q<T>(sql, params);
    if (rows.length >= min || Date.now() > end) return rows;
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** A unique tag so tests running side by side don't see each other's rows. */
export const tag = (name: string) => `${name}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
