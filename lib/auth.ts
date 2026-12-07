import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { createServiceClient } from "./supabase/admin";

export type Profile = { id: string; email: string; full_name: string | null; role: "pending" | "admin" };

function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

/** Signed-in user and profile. Promotes the user to admin if their email is listed in ADMIN_EMAILS. */
export async function getViewer(): Promise<{ profile: Profile } | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  let { data: profile } = await supabase.from("profiles").select("id,email,full_name,role").eq("id", user.id).maybeSingle<Profile>();
  const email = (user.email || "").toLowerCase();
  const shouldBeAdmin = user.email_confirmed_at && adminEmails().includes(email);

  if (!profile || (shouldBeAdmin && profile.role !== "admin")) {
    const svc = createServiceClient();
    const { data } = await svc
      .from("profiles")
      .upsert(
        { id: user.id, email: user.email!, full_name: (user.user_metadata?.full_name as string) || "", ...(shouldBeAdmin ? { role: "admin" } : {}) },
        { onConflict: "id" },
      )
      .select("id,email,full_name,role")
      .single<Profile>();
    profile = data;
  }
  return profile ? { profile } : null;
}

/** For pages and server actions: only admins get past this. */
export async function requireAdmin() {
  const viewer = await getViewer();
  if (!viewer) redirect("/admin/login");
  if (viewer.profile.role !== "admin") redirect("/admin");
  return { ...viewer, supabase: await createClient() };
}
