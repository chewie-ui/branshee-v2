"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { businesses, members, shopOrders, users } from "@/db/schema";
import { visitorKey } from "@/lib/client-ip";
import { withdrawalOpen } from "@/lib/withdrawal";
import { z } from "@/lib/zod";
import { ownerOf, recordAppNotifications } from "@/server/app-notifications";
import { rateLimit } from "@/server/auth/rate-limit";
import { emails } from "@/server/email/templates";
import { sendEmail } from "@/server/email/mailer";
import { orderByToken, shopOrigin } from "@/server/shop";

const schema = z.object({ name: z.string().trim().min(2).max(120), email: z.email().max(200), items: z.string().trim().max(600) });

/** Le client renonce à son achat : déclaration datée, accusé de réception par e-mail, vendeur prévenu. Le vendeur traite ensuite le retour et le remboursement. */
export async function withdrawOrder(token: string, input: unknown): Promise<{ ok: true } | { ok: false; error: "retry" | "fields" | "closed" }> {
  if (!rateLimit(`withdraw:${visitorKey(await headers())}`, 10, 60 * 60 * 1000).ok) return { ok: false, error: "retry" };
  const v = schema.safeParse(input);
  if (!v.success) return { ok: false, error: "fields" };
  const r = await orderByToken(token);
  if (!r || !withdrawalOpen(r.o)) return { ok: false, error: "closed" };
  const at = new Date();
  const done = await db.update(shopOrders).set({ withdrawnAt: at, withdrawal: v.data }).where(and(eq(shopOrders.id, r.o.id), isNull(shopOrders.withdrawnAt))).returning({ id: shopOrders.id });
  if (!done.length) return { ok: false, error: "closed" };
  const when = new Intl.DateTimeFormat("fr-BE", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Brussels" }).format(at);
  const p = { shopName: r.business, number: r.o.number, when, name: v.data.name, email: v.data.email, items: v.data.items || r.o.lines.map((l) => `${l.qty} × ${l.name}`).join(", ") };
  const [[owner], [biz]] = await Promise.all([
    db.select({ email: users.email }).from(members).innerJoin(users, eq(users.id, members.userId)).where(and(eq(members.businessId, r.o.businessId), eq(members.isOwner, true))),
    db.select({ id: businesses.id }).from(businesses).where(eq(businesses.id, r.o.businessId)),
  ]);
  // Accusé à l'adresse de la commande (le vrai client est toujours prévenu), et aussi à celle saisie si elle diffère.
  // Le lien de la commande ne part qu'à l'adresse de la commande.
  const orderEmail = (r.o.email ?? "").trim().toLowerCase();
  const typed = v.data.email.trim().toLowerCase();
  if (orderEmail) await sendEmail({ to: orderEmail, ...emails.shopWithdrawalAck({ ...p, url: `${shopOrigin()}/commande/${r.o.token}` }), template: "shop_withdrawal_ack", businessId: r.o.businessId }).catch((e) => console.error("[retractation] accusé", e));
  if (typed !== orderEmail) await sendEmail({ to: typed, ...emails.shopWithdrawalAck({ ...p, url: shopOrigin() }), template: "shop_withdrawal_ack", businessId: r.o.businessId }).catch((e) => console.error("[retractation] accusé", e));
  if (owner) await sendEmail({ to: owner.email, ...emails.shopWithdrawalNew({ ...p, url: `${shopOrigin()}/app/boutique` }), template: "shop_withdrawal_new", businessId: r.o.businessId }).catch((e) => console.error("[retractation] vendeur", e));
  const ownerId = biz ? await ownerOf(biz.id) : null;
  if (ownerId) await recordAppNotifications([ownerId], { kind: "order", title: `Rétractation : commande n° ${r.o.number}`, body: `${v.data.name} renonce à son achat.`, url: "/app/boutique", businessId: r.o.businessId }).catch(() => {});
  revalidatePath(`/commande/${token}`);
  revalidatePath(`/espace-client/commandes/${token}`);
  return { ok: true };
}
