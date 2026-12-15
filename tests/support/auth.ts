import { createPrivateKey, sign, type JsonWebKey } from "node:crypto";

// Signs Cognito-style ID tokens with the test key made by scripts/test.mjs. The app checks them
// exactly like real Cognito tokens (lib/auth.ts trusts the test key only when TEST_JWKS is set).

const b64 = (v: object | Buffer) => Buffer.from(v instanceof Buffer ? v : JSON.stringify(v)).toString("base64url");

export function idToken(user: { sub: string; email: string; name?: string; verified?: boolean }) {
  const jwk = JSON.parse(process.env.TEST_PRIVATE_JWK || "null") as JsonWebKey & { kid: string };
  if (!jwk) throw new Error("Run the tests with npm test (scripts/test.mjs sets up the test key).");
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT", kid: jwk.kid };
  const claims = {
    sub: user.sub, email: user.email, email_verified: user.verified ?? true, name: user.name ?? "Test Admin",
    iss: `https://cognito-idp.us-west-2.amazonaws.com/${process.env.COGNITO_USER_POOL_ID}`,
    aud: process.env.COGNITO_CLIENT_ID, token_use: "id", auth_time: now, iat: now, exp: now + 3600,
  };
  const body = `${b64(header)}.${b64(claims)}`;
  const sig = sign("RSA-SHA256", Buffer.from(body), createPrivateKey({ key: jwk, format: "jwk" }));
  return `${body}.${b64(sig)}`;
}

export const ADMIN = { sub: "test-admin", email: "admin@test.local", name: "Test Admin" };
export const STRANGER = { sub: "test-pending", email: "someone@test.local", name: "Someone New" };

/** Cookie that signs a browser or API request in as this user. */
export const authCookie = (baseURL: string, user = ADMIN) => ({
  name: "crm_id", value: idToken(user), url: baseURL,
});
