import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import { poolConfig } from "../../lib/db-config";

// RDS changes the database password every week. In December 2026 the site kept using a saved copy and
// was cut off from its database, so the password has to be looked up fresh for every connection.
test("a changed database password is picked up without a deploy", async () => {
  let password = "first";
  const asked: string[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      asked.push(JSON.parse(body).SecretId);
      res.setHeader("content-type", "application/x-amz-json-1.1");
      res.end(JSON.stringify({ SecretString: JSON.stringify({ username: "crm_admin", password }) }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const saved = { ...process.env };
  try {
    Object.assign(process.env, {
      DB_HOST: "db.invalid", DB_SECRET_ARN: "test-secret", DATABASE_URL: "postgres://old:stale@db.invalid/crm",
      AWS_ENDPOINT_URL_SECRETS_MANAGER: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      AWS_ACCESS_KEY_ID: "test", AWS_SECRET_ACCESS_KEY: "test", AWS_REGION: "us-west-2",
    });
    const config = poolConfig();
    expect(config.connectionString).toBeUndefined(); // it would override the looked-up password
    const lookUp = config.password as () => Promise<string>;
    expect(await lookUp()).toBe("first");
    password = "second";
    expect(await lookUp()).toBe("second");
    expect(asked).toEqual(["test-secret", "test-secret"]);
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
    server.closeAllConnections();
    server.close();
  }
});
