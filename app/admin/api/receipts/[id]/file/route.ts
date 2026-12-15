import { getViewer } from "@/lib/auth";
import { isUuid, row } from "@/lib/db";
import { loadReceiptFile } from "@/lib/receipts";

// Shows the original receipt photo or PDF to signed-in admins.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await getViewer();
  if (viewer?.profile.role !== "admin") return new Response("Sign in again", { status: 401 });
  if (!isUuid(id)) return new Response("Not found", { status: 404 });
  const r = await row<{ file_key: string; file_name: string | null }>("select file_key, file_name from receipts where id = $1", [id]);
  if (!r) return new Response("Not found", { status: 404 });
  const file = await loadReceiptFile(r.file_key);
  return new Response(Buffer.from(file.bytes), {
    headers: {
      "Content-Type": file.type,
      "Content-Disposition": `inline; filename="${(r.file_name || "receipt").replace(/[^\w.\- ]/g, "")}"`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
