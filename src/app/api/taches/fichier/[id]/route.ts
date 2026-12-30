import { isImage, isPdfMime } from "@/lib/task-files";
import { currentContext } from "@/server/context";
import { readPrivateFile } from "@/server/storage";
import { guestForFile, taskFileFor } from "@/server/task-files";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Fichier joint à une tâche, déchiffré à la volée : seulement pour ceux qui voient la tâche. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = (await guestForFile(id)) ?? (await currentContext());
  if (!ctx) return new Response(null, { status: 401 });
  const f = await taskFileFor(ctx, id);
  const data = f ? await readPrivateFile(f.ref).catch(() => null) : null;
  if (!f || !data) return new Response(null, { status: 404 });
  // Une image ou un PDF s'ouvre dans le navigateur ; tout autre document se télécharge.
  const open = (isImage(f.mime) || isPdfMime(f.mime)) && !new URL(req.url).searchParams.has("dl");
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": f.mime, "Content-Length": String(data.length), "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `${open ? "inline" : "attachment"}; filename="fichier"; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (x) => `%${x.charCodeAt(0).toString(16).toUpperCase()}`)}`,
      "Cache-Control": "private, no-cache",
    },
  });
}
