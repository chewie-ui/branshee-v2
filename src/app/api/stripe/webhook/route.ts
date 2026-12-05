import type Stripe from "stripe";
import { completeCheckout, syncSubscription, notifyPeppolInvoice } from "@/server/billing";
import { peppolSettings, sendStripeDocument } from "@/server/peppol";
import { stripe } from "@/server/payments";
import { recordStripeCreditNote, recordStripeInvoice } from "@/server/stripe-sales";
import { recordError } from "@/server/health";
import { completeSmsTopup } from "@/server/sms";
import { completeShopPayment, expireShopCheckout } from "@/server/shop";

/**
 * Webhook Stripe (abonnements) : renouvellements, résiliations, échecs de paiement, changements faits
 * depuis le portail. Signature vérifiée avec STRIPE_WEBHOOK_SECRET.
 */
export async function POST(req: Request) {
  const s = stripe();
  // Plusieurs secrets possibles (séparés par des virgules) : un par adresse de webhook déclarée chez Stripe
  // (branshee.com et skydev.be pointent sur la même application après la fusion).
  const secrets = (process.env.STRIPE_WEBHOOK_SECRET ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!s || !secrets.length) return new Response("Non configuré", { status: 503 });
  const body = await req.text();
  const signature = req.headers.get("stripe-signature") ?? "";
  let event: Stripe.Event | null = null;
  for (const secret of secrets) {
    try {
      event = s.webhooks.constructEvent(body, signature, secret);
      break;
    } catch {
      /* secret suivant */
    }
  }
  if (!event) return new Response("Signature invalide", { status: 400 });
  try {
    switch (event.type) {
      case "checkout.session.completed":
        if (event.data.object.mode === "payment") {
          if (event.data.object.metadata?.type === "shop_order") await completeShopPayment(event.data.object);
          else await completeSmsTopup(event.data.object);
        }
        else await completeCheckout(event.data.object);
        break;
      case "checkout.session.expired":
        await expireShopCheckout(event.data.object);
        break;
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await syncSubscription(event.data.object);
        break;
      case "invoice.paid":
      case "invoice.payment_failed": {
        if (event.type === "invoice.paid") {
          const inv = event.data.object;
          // Vente de Skydev : dans la comptabilité de l'entreprise Skydev (rattrapage chaque jour sinon).
          void recordStripeInvoice(inv).catch((e) => console.error("[compta] vente Stripe :", e));
          // Peppol automatique (en tâche de fond : le PDF et le réseau peuvent être lents ; rattrapage chaque jour).
          if (peppolSettings().auto) { if (inv.id && inv.customer_tax_ids?.length) void sendStripeDocument(inv.id).catch((e) => console.error("[peppol] envoi :", e)); }
          else await notifyPeppolInvoice(inv).catch((e) => console.error("[peppol] alerte :", e));
        }
        const subId = (event.data.object as unknown as { subscription?: string | null; parent?: { subscription_details?: { subscription?: string } } }).subscription ?? (event.data.object as unknown as { parent?: { subscription_details?: { subscription?: string } } }).parent?.subscription_details?.subscription;
        if (subId) await syncSubscription(await s.subscriptions.retrieve(subId));
        break;
      }
      case "credit_note.created":
        void recordStripeCreditNote(event.data.object).catch((e) => console.error("[compta] note de crédit Stripe :", e));
        if (peppolSettings().auto) void sendStripeDocument(event.data.object.id).catch((e) => console.error("[peppol] envoi :", e));
        break;
    }
  } catch (e) {
    console.error("[stripe webhook]", event.type, e);
    await recordError({ source: "stripe", message: `${event.type} : ${e instanceof Error ? e.message : String(e)}`, detail: e instanceof Error ? e.stack : null, path: "/api/stripe/webhook" });
    return new Response("Erreur", { status: 500 });
  }
  return Response.json({ received: true });
}
