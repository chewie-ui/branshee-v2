import { getSessionUser } from "@/server/auth/session";
import { peppolXml } from "@/server/peppol";

/** Fichier Peppol archivé (envoyé ou reçu), tel quel : c'est l'original légal. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSessionUser();
  if (!s?.user.isSuperadmin || s.impersonatedById) return new Response("Introuvable", { status: 404 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Introuvable", { status: 404 });
  const r = await peppolXml(id);
  if (!r?.xml) return new Response("Introuvable", { status: 404 });
  const name = (r.number ?? id).replace(/[^\w.-]+/g, "_");
  return new Response(r.xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="peppol-${name}.xml"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
