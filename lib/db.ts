import "server-only";
import { Pool, types, type PoolConfig } from "pg";
import { RDS_CA } from "./rds-ca";

// Postgres returns these as strings; turn them into what the pages expect.
types.setTypeParser(1700, (v) => Number(v)); // numeric -> number
types.setTypeParser(20, (v) => Number(v)); // bigint (count) -> number
types.setTypeParser(1082, (v) => v); // date -> "YYYY-MM-DD"
types.setTypeParser(1184, (v) => new Date(v).toISOString()); // timestamptz -> ISO string

export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return v;
}

/** Connection settings. Verifies the server's certificate unless DATABASE_SSL=off (local testing only). */
export function poolConfig(): PoolConfig {
  const ssl = process.env.DATABASE_SSL === "off" ? false : { ca: RDS_CA, rejectUnauthorized: true };
  return { connectionString: env("DATABASE_URL"), ssl, max: 3, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 };
}

const g = globalThis as unknown as { __crmPool?: Pool };
export function db(): Pool {
  if (!g.__crmPool) g.__crmPool = new Pool(poolConfig());
  return g.__crmPool;
}

export async function rows<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db().query(sql, params)).rows as T[];
}

export async function row<T>(sql: string, params: unknown[] = []): Promise<T | null> {
  return ((await db().query(sql, params)).rows[0] as T) ?? null;
}

// Table and column names below always come from this codebase, never from user input.
type Values = Record<string, unknown>;
const cols = (v: Values) => Object.keys(v).filter((k) => v[k] !== undefined);

export async function insert<T = { id: string }>(table: string, values: Values, returning = "id"): Promise<T> {
  const keys = cols(values);
  const sql = `insert into ${table} (${keys.join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")}) returning ${returning}`;
  return (await db().query(sql, keys.map((k) => values[k]))).rows[0] as T;
}

export async function update<T = { id: string }>(table: string, id: string, values: Values, returning = "id"): Promise<T | null> {
  const keys = cols(values);
  const sql = `update ${table} set ${keys.map((k, i) => `${k} = $${i + 1}`).join(", ")} where id = $${keys.length + 1} returning ${returning}`;
  return ((await db().query(sql, [...keys.map((k) => values[k]), id])).rows[0] as T) ?? null;
}

export const isUuid = (s: string | null | undefined): s is string =>
  !!s && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
