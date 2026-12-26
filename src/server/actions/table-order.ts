"use server";

import { headers } from "next/headers";
import { z } from "@/lib/zod";
import { clientIp } from "@/lib/client-ip";
import { MAX_LINES, MAX_QTY } from "@/lib/orders";
import { rateLimit } from "@/server/auth/rate-limit";
import { createOrder, kioskByToken, tableByToken } from "@/server/orders";

type Result = { ok: true; number: number; track: string } | { ok: false; error: string };

const schema = z.object({
  token: z.string().regex(/^[\w-]{10,40}$/),
  lines: z.array(z.object({ itemId: z.uuid(), qty: z.number().int().min(1).max(MAX_QTY), choices: z.array(z.string().max(16)).max(60).optional(), note: z.string().trim().max(120).optional() })).min(1, "Votre commande est vide.").max(MAX_LINES),
  name: z.string().trim().max(60),
  note: z.string().trim().max(300),
});

/**
 * Commande envoyée par un client depuis le QR code de sa table (sans compte). Les prix viennent toujours
 * de la carte en base, jamais du navigateur. Limité par adresse IP et par table contre les abus.
 */
export async function placeTableOrder(input: z.input<typeof schema>): Promise<Result> {
  const v = schema.safeParse(input);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "Commande invalide." };
  const ip = clientIp(await headers()) ?? "inconnue";
  if (!rateLimit(`order:${ip}`, 12, 10 * 60_000).ok || !rateLimit(`order-table:${v.data.token}`, 30, 10 * 60_000).ok) return { ok: false, error: "Trop de commandes en peu de temps. Patientez un instant ou appelez le personnel." };
  const t = await tableByToken(v.data.token);
  if (!t) return { ok: false, error: "Ce QR code n'est plus valable. Demandez-en un autre au personnel." };
  return createOrder(t.business, { tableId: t.table.id, label: t.table.label }, v.data);
}

const kioskSchema = z.object({ token: z.string().regex(/^[\w-]{20,64}$/), place: z.enum(["here", "away"]).nullable(), lines: schema.shape.lines });

/** Commande passée sur la borne du comptoir. Le client paie au comptoir avec son numéro. */
export async function placeKioskOrder(input: z.input<typeof kioskSchema>): Promise<Result> {
  const v = kioskSchema.safeParse(input);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "Commande invalide." };
  // Une borne enchaîne les clients : la limite suit la borne, pas l'adresse IP du commerce.
  if (!rateLimit(`order-kiosk:${v.data.token}`, 80, 10 * 60_000).ok) return { ok: false, error: "Trop de commandes en peu de temps. Adressez-vous au comptoir." };
  const k = await kioskByToken(v.data.token);
  if (!k) return { ok: false, error: "Cette borne n'est plus active. Adressez-vous au comptoir." };
  const place = v.data.place === "away" ? "Borne · À emporter" : v.data.place === "here" ? "Borne · Sur place" : "Borne";
  return createOrder(k.business, { tableId: null, label: place }, { lines: v.data.lines });
}
