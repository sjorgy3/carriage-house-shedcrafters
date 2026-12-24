// Runs the automated tests: unit, API and browser tests against a production build of the app
// and a throwaway Postgres database. Nothing touches the real database, email, Google or AWS.
//
//   npm test                     everything
//   npm test -- --project=api    one group (unit, api, e2e, mobile)
//   npm test -- --no-build ...   reuse the last test build
//
// Uses TEST_DATABASE_URL if set (CI); otherwise starts a temporary Postgres with initdb (Homebrew's
// postgresql@17/18 or anything on PATH).
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { FAKE, startFakeAds } from "../tests/support/fake-ads.mjs";

const args = process.argv.slice(2);
const noBuild = args.includes("--no-build");
const pwArgs = args.filter((a) => a !== "--no-build");
const PORT = process.env.TEST_PORT || "3210";

function pgBin() {
  const candidates = [process.env.PG_BIN, "/opt/homebrew/opt/postgresql@18/bin", "/opt/homebrew/opt/postgresql@17/bin", "/usr/local/opt/postgresql@17/bin", "/usr/lib/postgresql/17/bin", "/usr/lib/postgresql/16/bin"];
  for (const dir of candidates) if (dir && existsSync(join(dir, "initdb"))) return dir;
  const found = spawnSync("sh", ["-c", "command -v initdb"], { encoding: "utf8" }).stdout.trim();
  if (found) return found.replace(/\/initdb$/, "");
  throw new Error("Postgres isn't installed. Run: brew install postgresql@18 (or set TEST_DATABASE_URL).");
}

let stopDb = () => {};
async function startDb() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const bin = pgBin();
  const dir = mkdtempSync(join(tmpdir(), "ch-testdb-"));
  const port = String(55000 + Math.floor(Math.random() * 1000));
  const env = { ...process.env, LC_ALL: "en_US.UTF-8", LANG: "en_US.UTF-8" };
  execFileSync(join(bin, "initdb"), ["-D", join(dir, "data"), "-U", "postgres", "-A", "trust", "-E", "UTF8", "--no-instructions"], { env, stdio: "ignore" });
  execFileSync(join(bin, "pg_ctl"), ["-D", join(dir, "data"), "-l", join(dir, "log"), "-w", "-o", `-p ${port} -k ${dir} -c listen_addresses=localhost -c fsync=off`, "start"], { env, stdio: "ignore" });
  stopDb = () => {
    spawnSync(join(bin, "pg_ctl"), ["-D", join(dir, "data"), "-m", "immediate", "stop"], { env, stdio: "ignore" });
    rmSync(dir, { recursive: true, force: true });
  };
  return `postgres://postgres@localhost:${port}/postgres`;
}

const run = (cmd, argv, env) => new Promise((resolve) => {
  const child = spawn(cmd, argv, { env, stdio: "inherit" });
  child.on("exit", (code) => resolve(code ?? 1));
});

let code = 1;
let fake = null;
try {
  const fakePort = String(Number(PORT) + 1);
  fake = await startFakeAds(fakePort);
  const fakeUrl = `http://localhost:${fakePort}`;
  const url = await startDb();
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
  await client.end();

  // A signing key so tests can sign in like Cognito would (see tests/support/auth.ts)
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = randomUUID();
  const pub = { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" };
  const priv = { ...privateKey.export({ format: "jwk" }), kid };

  const env = {
    ...process.env,
    NODE_ENV: "production",
    DATABASE_URL: url,
    DATABASE_SSL: "off",
    COGNITO_DOMAIN: "https://test-login.invalid",
    COGNITO_USER_POOL_ID: "us-west-2_TestPool1",
    COGNITO_CLIENT_ID: "test-client",
    COGNITO_CLIENT_SECRET: "test-secret",
    ADMIN_EMAILS: "admin@test.local",
    TEST_JWKS: JSON.stringify({ keys: [pub] }),
    TEST_PRIVATE_JWK: JSON.stringify(priv),
    TEST_BASE_URL: `http://localhost:${PORT}`,
    TEST_PORT: PORT,
    NEXT_TELEMETRY_DISABLED: "1",
    // Ad platforms: the fake servers in tests/support/fake-ads.mjs
    GOOGLE_OAUTH_AUTH_URL: `${fakeUrl}/google/auth`,
    GOOGLE_OAUTH_TOKEN_URL: `${fakeUrl}/google/token`,
    GOOGLE_ADS_API_BASE: `${fakeUrl}/ads`,
    GA4_DATA_API_BASE: `${fakeUrl}/gadata`,
    GA4_ADMIN_API_BASE: `${fakeUrl}/gaadmin`,
    META_GRAPH_BASE: `${fakeUrl}/meta`,
    GOOGLE_OAUTH_CLIENT_ID: FAKE.googleClient,
    GOOGLE_OAUTH_CLIENT_SECRET: FAKE.googleSecret,
    CRON_SECRET: randomUUID() + randomUUID(),
    FAKE_ADS_URL: fakeUrl,
    // The customer's reply email goes to the fake server too
    QUOTE_EMAIL_FROM: "Carriage House Sheds <quotes@test.local>",
    QUOTE_EMAIL_HOURLY_CAP: "1000",
    AWS_ENDPOINT_URL_SESV2: fakeUrl,
  };
  // Keep real services out of tests
  for (const k of ["DB_HOST", "DB_SECRET_ARN", "ANTHROPIC_API_KEY", "RECEIPTS_BUCKET", "GOOGLE_SERVICE_ACCOUNT_EMAIL", "GOOGLE_PRIVATE_KEY", "GOOGLE_CALENDAR_ID", "APP_URL", "AWS_PROFILE", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"]) delete env[k];
  Object.assign(env, { AWS_ACCESS_KEY_ID: "test", AWS_SECRET_ACCESS_KEY: "test" }); // fake, for the email client
  // next start reports its own default port (3000) to the app, so say where it really is
  env.APP_URL = `http://localhost:${PORT}`;

  const wantsBrowserOrApi = !pwArgs.some((a) => a === "--project=unit");
  if (!wantsBrowserOrApi) env.SKIP_WEBSERVER = "1";
  if (wantsBrowserOrApi && !noBuild) {
    console.log("Building the app for tests…");
    code = await run("npx", ["next", "build"], env);
    if (code !== 0) throw new Error("Build failed");
  }
  code = await run("npx", ["playwright", "test", ...pwArgs], env);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  code = code || 1;
} finally {
  fake?.close();
  stopDb();
}
process.exit(code);
