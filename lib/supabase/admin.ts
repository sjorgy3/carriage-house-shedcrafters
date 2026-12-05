import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "./server";

/** Server-only client with the service key. Bypasses Row Level Security: use sparingly. */
export function createServiceClient() {
  return createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
