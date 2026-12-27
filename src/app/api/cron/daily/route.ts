import { checkGoogleConnections } from "@/server/google";
import { cronAuthorized } from "@/server/cron-auth";
import { recordError, trackJob } from "@/server/health";
import { sendInvoiceReminders } from "@/server/invoice-mailing";
import { reconcileReferrals } from "@/server/billing";
import { purgeOldLogs } from "@/server/retention";
import { peppolCatchUp } from "@/server/peppol";
import { salesPeppolRetry } from "@/server/sales-peppol";
import { sendComptaReminders } from "@/server/compta-guide";
import { syncStripeSales } from "@/server/stripe-sales";
import { syncAllBanks } from "@/server/bank/ledger";
import { indexNowSitemap } from "@/server/indexnow";
import { reconcileSkydevUsers, sendCreateBusinessNudges, sendSalesFollowUps, sendLowStockAlerts, sendGrantExpiryReminders, sendOnboardingNudges, sendPlanEndedNotices } from "@/server/jobs";

export const dynamic = "force-dynamic";

/**
 * Une fois par jour (10 h) : relances « Bien démarrer » (J+1, J+3), « créez votre établissement »,
 * fin d'accès offert (J-7, J-1).
 *   0 10 * * * curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://branshee.com/api/cron/daily
 */
export async function POST(req: Request) {
  if (!cronAuthorized(req)) return Response.json({ error: "Non autorisé" }, { status: 401 });
  const run = async (label: string, fn: () => Promise<number>) => fn().catch(async (e) => {
    console.error(`[cron] ${label} :`, e);
    await recordError({ source: "cron", message: `${label} : ${e instanceof Error ? e.message : String(e)}`, detail: e instanceof Error ? e.stack : null, path: "/api/cron/daily" });
    return -1;
  });
  // Rattrapage des seules ventes Stripe, sans relancer les e-mails du jour.
  if (new URL(req.url).searchParams.get("seulement") === "ventes-stripe") return Response.json({ stripeSales: await run("ventes Stripe → compta Skydev", syncStripeSales) });
  return Response.json(await trackJob("daily", async () => ({
    onboardingNudges: await run("relances", sendOnboardingNudges),
    createBusinessNudges: await run("créez votre établissement", sendCreateBusinessNudges),
    grantReminders: await run("fin d'accès offert", sendGrantExpiryReminders),
    planEnded: await run("réservation fermée (fin d’essai)", sendPlanEndedNotices),
    skydevUsers: await run("utilisateurs Skydev", reconcileSkydevUsers),
    salesFollowUps: await run("relances Ventes", sendSalesFollowUps),
    lowStock: await run("stock bas", sendLowStockAlerts),
    invoiceReminders: await run("relances factures", sendInvoiceReminders),
    referrals: await run("parrainages", reconcileReferrals),
    retention: await run("durées de conservation", purgeOldLogs),
    indexNow: await run("IndexNow (Bing)", indexNowSitemap),
    peppol: await run("Peppol (rattrapage des envois)", peppolCatchUp),
    clientsPeppol: await run("Peppol entreprises (rattrapage)", salesPeppolRetry),
    comptaReminders: await run("rappels d'échéances compta", () => sendComptaReminders()),
    calendars: await run("connexions Google Agenda", checkGoogleConnections),
    banks: await run("relève des banques", syncAllBanks),
    stripeSales: await run("ventes Stripe → compta Skydev", syncStripeSales),
  })));
}
