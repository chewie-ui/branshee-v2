import { parsePeriod, periodKey, periodRange } from "@/lib/accounting";
import { todayIn } from "@/lib/planning";
import { journalCsv } from "@/server/accounting-journal";
import { requireContext } from "@/server/context";
import { csvResponse } from "@/server/csv";

/** Journal de la période pour le comptable, en tableau (CSV). */
export async function GET(req: Request) {
  const ctx = await requireContext("invoices.view");
  const p = parsePeriod(new URL(req.url).searchParams.get("p") ?? undefined, todayIn(ctx.business.timezone || "Europe/Brussels"));
  const { from, to } = periodRange(p);
  return csvResponse(`comptabilite-${periodKey(p)}.csv`, await journalCsv(ctx, from, to));
}
