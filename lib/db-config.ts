import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import type { PoolConfig } from "pg";
import { RDS_CA } from "./rds-ca";

let client: SecretsManagerClient | undefined;

/** The database password as it is right now. */
async function currentPassword(secretId: string): Promise<string> {
  client ??= new SecretsManagerClient({ region: process.env.AWS_REGION || "us-west-2" });
  const { SecretString } = await client.send(new GetSecretValueCommand({ SecretId: secretId }));
  const password = SecretString && JSON.parse(SecretString).password;
  if (!password) throw new Error("The database secret has no password in it.");
  return password;
}

/**
 * Connection settings. On AWS, DB_HOST and DB_SECRET_ARN are set and the password is looked up for every
 * new connection: RDS changes it every week, so a saved copy stops working. Elsewhere, DATABASE_URL is used.
 * Verifies the server's certificate unless DATABASE_SSL=off (local testing only).
 */
export function poolConfig(): PoolConfig {
  const ssl = process.env.DATABASE_SSL === "off" ? false : { ca: RDS_CA, rejectUnauthorized: true };
  const common = { ssl, max: 3, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 };
  const { DB_HOST, DB_SECRET_ARN, DATABASE_URL } = process.env;
  if (DB_HOST && DB_SECRET_ARN) {
    return { ...common, host: DB_HOST, port: 5432, user: "crm_admin", database: "crm", password: () => currentPassword(DB_SECRET_ARN) };
  }
  if (!DATABASE_URL) throw new Error("Set DATABASE_URL, or DB_HOST and DB_SECRET_ARN. See .env.example.");
  return { ...common, connectionString: DATABASE_URL };
}
