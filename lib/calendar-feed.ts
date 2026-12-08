import "server-only";
import { randomBytes } from "node:crypto";
import { db, row } from "./db";

// Secret key in the calendar feed address (/api/calendar/<key>.ics). Anyone with the address
// can read the job calendar, so it's long and random, and admins can replace it.

export async function feedKey(): Promise<string> {
  const existing = await row<{ value: string }>("select value from settings where key = 'calendar_feed_key'");
  if (existing) return existing.value;
  const created = await row<{ value: string }>(
    `insert into settings (key, value) values ('calendar_feed_key', $1)
     on conflict (key) do update set value = settings.value returning value`,
    [randomBytes(24).toString("base64url")],
  );
  return created!.value;
}

export async function resetFeedKey() {
  await db().query(
    `insert into settings (key, value) values ('calendar_feed_key', $1)
     on conflict (key) do update set value = excluded.value`,
    [randomBytes(24).toString("base64url")],
  );
}

export async function feedKeyMatches(key: string) {
  if (!/^[\w-]{20,64}$/.test(key)) return false;
  const k = await row<{ value: string }>("select value from settings where key = 'calendar_feed_key'");
  return !!k && k.value === key;
}
