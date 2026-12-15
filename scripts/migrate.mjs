// Applies db/schema.sql to DATABASE_URL. Safe to re-run.  Usage: npm run db:migrate
import { readFileSync } from "node:fs";
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) { console.error("Set DATABASE_URL first (see .env.example)."); process.exit(1); }
const caFile = readFileSync(new URL("../lib/rds-ca.ts", import.meta.url), "utf8");
const ca = caFile.slice(caFile.indexOf("`") + 1, caFile.lastIndexOf("`"));
const ssl = process.env.DATABASE_SSL === "off" ? false : { ca, rejectUnauthorized: true };

const client = new pg.Client({ connectionString: url, ssl });
await client.connect();
await client.query(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
const { rows } = await client.query("select table_name from information_schema.tables where table_schema = 'public' order by 1");
console.log("Schema applied. Tables:", rows.map((r) => r.table_name).join(", "));
await client.end();
