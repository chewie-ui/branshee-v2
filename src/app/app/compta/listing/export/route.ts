import { todayIn } from "@/lib/planning";
import { listingFor } from "@/server/accounting";
import { requireContext } from "@/server/context";
import { csvResponse, toCsv } from "@/server/csv";

/** Listing clients en CSV (n° de TVA, client, HTVA, TVA). */
export async function GET(req: Request) {
  const ctx = await requireContext("invoices.view", { app: "compta" });
  const cur = Number(todayIn(ctx.business.timezone).slice(0, 4));
  const q = Number(new URL(req.url).searchParams.get("annee"));
  const year = q >= 2020 && q <= cur ? q : cur - 1;
  const l = await listingFor(ctx.business.id, year);
  const n = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  return csvResponse(`listing-clients-${year}.csv`, toCsv(["N° de TVA", "Client", "Montant HTVA", "TVA"], l.rows.map((r) => [r.vat, r.name, n(r.ht), n(r.vatAmount)])));
}
