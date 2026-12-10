"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { loginEvents } from "@/db/schema";
import { clientIp } from "@/lib/client-ip";
import { checkMailLogin } from "@/server/auth/mail-login";
import { rateLimit } from "@/server/auth/rate-limit";
import { createSession } from "@/server/auth/session";

/** Bouton d'un e-mail d'accueil ou de relance : ouvre la session si le lien est encore bon, sinon mène à la connexion. */
export async function enterFromMail(token: string) {
  const h = await headers();
  const ip = clientIp(h) ?? null;
  if (!rateLimit(`mail-login:${ip ?? "?"}`, 20, 3600_000).ok) redirect("/connexion");
  const res = await checkMailLogin(String(token));
  if (!res.ok) redirect(res.email ? `/connexion?lien=1&email=${encodeURIComponent(res.email)}` : "/connexion?lien=1");
  await createSession(res.userId, { ip, userAgent: h.get("user-agent") });
  await db.insert(loginEvents).values({ userId: res.userId, method: "email_link", ip });
  redirect("/app");
}
