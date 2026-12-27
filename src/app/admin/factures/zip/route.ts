import { safeFileName, uniqueNames, zipOf } from "@/lib/zip";
import { adminSession } from "@/server/admin";
import { filterDocs, listAdminDocuments, toKeep, type AdminDoc } from "@/server/admin-invoices";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels" }).format(d);

/** Le PDF chez Stripe, avec un second essai si la connexion a échoué. */
async function pdfOf(d: AdminDoc, retry = true): Promise<Uint8Array | null> {
  try {
    const res = await fetch(d.pdf!, { signal: AbortSignal.timeout(20_000), redirect: "follow" });
    if (res.ok && (res.headers.get("content-type") ?? "").includes("pdf")) return new Uint8Array(await res.arrayBuffer());
  } catch {
    /* second essai ci-dessous */
  }
  return retry ? pdfOf(d, false) : null;
}

/** Toutes les factures des clients Skydev (PDF) dans un seul fichier, pour un mois ou depuis le début. */
export async function GET(req: Request) {
  if (!(await adminSession())) return new Response("Introuvable", { status: 404 });
  const q = new URL(req.url).searchParams.get("periode") ?? "";
  const period = /^\d{4}(-\d{2})?$/.test(q) ? q : "";
  const { docs } = await listAdminDocuments();
  const list = filterDocs(docs, { period }).filter(toKeep).sort((a, b) => a.date.getTime() - b.date.getTime());
  const unique = uniqueNames();

  async function* files() {
    const missing: string[] = [];
    for (let i = 0; i < list.length; i += 4) {
      const part = list.slice(i, i + 4);
      const got = await Promise.all(part.map((d) => pdfOf(d)));
      for (const [k, data] of got.entries()) {
        const d = part[k]!;
        const name = safeFileName(`${day(d.date)} ${d.kind === "credit" ? "Note de crédit" : "Facture"} ${d.number} ${d.customerName || d.businessName || ""}`);
        if (data) yield { name: unique(`${name}.pdf`), data };
        else missing.push(name);
      }
    }
    if (missing.length) yield { name: "Factures manquantes.txt", data: new Uint8Array(Buffer.from(`﻿Stripe n'a pas donné ces factures. Réessayez dans quelques minutes :\r\n\r\n${missing.join("\r\n")}\r\n`, "utf8")) };
  }

  const zip = zipOf(files());
  const body = new ReadableStream<Uint8Array>({
    async pull(c) { const { done, value } = await zip.next(); if (done) c.close(); else c.enqueue(value); },
    async cancel() { await zip.return(undefined); },
  });
  return new Response(body, { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="factures-skydev-${period || "toutes"}.zip"`, "Cache-Control": "private, no-store", "X-Accel-Buffering": "no" } });
}
