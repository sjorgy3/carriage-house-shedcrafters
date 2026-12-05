import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Landing page for the "confirm your email" and "reset password" links Supabase sends.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next");
  if (code) {
    const supabase = await createClient();
    await supabase.auth.exchangeCodeForSession(code);
  }
  const safeNext = next && next.startsWith("/admin") ? next : "/admin";
  return NextResponse.redirect(new URL(safeNext, url.origin));
}
