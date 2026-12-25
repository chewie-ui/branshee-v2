import { importStatement, type ImportResult } from "@/server/bank/import";
import { requireContext } from "@/server/context";

export const dynamic = "force-dynamic";

/**
 * Import d'un relevé. Lire un long PDF peut dépasser les 60 secondes après lesquelles nginx coupe une réponse muette :
 * un espace part toutes les 10 secondes (sans effet sur le JSON qui suit).
 */
export async function POST(req: Request) {
  // Les pages publiques des clients vivent sur des sous-domaines voisins : seul l'espace professionnel lui-même peut envoyer un relevé.
  if (req.headers.get("sec-fetch-site") !== "same-origin") return Response.json({ ok: false, error: "Demande refusée." } satisfies ImportResult, { status: 403 });
  const ctx = await requireContext("invoices.manage", { app: "compta" });
  if (ctx.impersonating) return Response.json({ ok: false, error: "Action réservée au titulaire du compte (session de supervision)." } satisfies ImportResult);
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File) || !file.size) return Response.json({ ok: false, error: "Choisissez un fichier." } satisfies ImportResult);
  const enc = new TextEncoder();
  let beat: ReturnType<typeof setInterval> | undefined;
  const body = new ReadableStream<Uint8Array>({
    async start(c) {
      // La personne a pu fermer la page : l'import va au bout, l'envoi est simplement ignoré.
      const send = (s: string) => { try { c.enqueue(enc.encode(s)); } catch { clearInterval(beat); } };
      send(" ");
      beat = setInterval(() => send(" "), 10_000);
      const r = await importStatement(ctx, file).catch((e: unknown): ImportResult => { console.error("[banque] import :", e instanceof Error ? e.message : e); return { ok: false, error: "L'import n'a pas abouti. Réessayez." }; });
      clearInterval(beat);
      send(JSON.stringify(r));
      try { c.close(); } catch { /* déjà fermé */ }
    },
    cancel() { clearInterval(beat); },
  });
  return new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
