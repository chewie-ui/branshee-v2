import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { appointments, businesses, googleCalendarConnections, members } from "@/db/schema";
import { decrypt, encrypt } from "@/lib/field-crypto";
import { recordAppNotifications } from "@/server/app-notifications";
import { businessHas } from "@/server/plan";
import { isStaging } from "@/lib/staging";

/**
 * Google : connexion (« Continuer avec Google ») et synchronisation Google Agenda.
 * Appels REST directs (pas de SDK) ; jetons de rafraîchissement chiffrés en base.
 */
export const googleConfigured = () => !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
const appUrl = () => (process.env.APP_URL ?? "https://branshee.com").replace(/\/$/, "");
const stateKey = () => createHmac("sha256", "google-state").update(process.env.DATA_ENCRYPTION_KEY ?? "dev").digest();

/** `state` signé (anti-CSRF) : porte l'intention, le compte et la page de retour. */
export function signState(data: Record<string, string>) {
  const payload = Buffer.from(JSON.stringify({ ...data, n: randomBytes(8).toString("hex"), e: Date.now() + 10 * 60000 })).toString("base64url");
  return `${payload}.${createHmac("sha256", stateKey()).update(payload).digest("base64url")}`;
}
export function readState(state: string): Record<string, string> | null {
  const [payload, sig] = state.split(".");
  if (!payload || !sig) return null;
  const a = Buffer.from(sig, "base64url");
  const b = createHmac("sha256", stateKey()).update(payload).digest();
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const v = JSON.parse(Buffer.from(payload, "base64url").toString()) as Record<string, string> & { e: number };
    return v.e > Date.now() ? v : null;
  } catch {
    return null;
  }
}

export function authUrl(kind: "login" | "calendar", state: string) {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: `${appUrl()}/auth/google/retour`,
    response_type: "code",
    state,
    scope: kind === "calendar" ? "openid email https://www.googleapis.com/auth/calendar.events" : "openid email profile",
    ...(kind === "calendar" ? { access_type: "offline", prompt: "consent", include_granted_scopes: "true" } : { prompt: "select_account" }),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export async function exchangeCode(code: string) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: `${appUrl()}/auth/google/retour`, grant_type: "authorization_code" }),
  });
  if (!res.ok) throw new Error(`Google token ${res.status}`);
  const t = (await res.json()) as { access_token: string; refresh_token?: string; id_token?: string; scope?: string };
  // Identité lue via l'API userinfo (plutôt que de décoder le jeton d'identité soi-même).
  const info = (await (await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${t.access_token}` } })).json()) as { sub: string; email: string; email_verified: boolean; name?: string; picture?: string };
  return { ...t, info };
}

type Connection = typeof googleCalendarConnections.$inferSelect;
const tokens = new Map<string, { from: string; token: string; until: number }>();

/**
 * Jeton d'accès d'une connexion (gardé en mémoire le temps de sa validité). Accès expiré ou retiré chez Google : la
 * connexion est marquée « à refaire », pour ne plus jamais afficher « Connecté » alors que rien ne part.
 */
async function accessToken(c: Connection): Promise<string | null> {
  const kept = tokens.get(c.userId);
  if (kept && kept.from === c.refreshTokenEnc && kept.until > Date.now()) return kept.token;
  let refresh: string | null = null;
  try { refresh = decrypt(c.refreshTokenEnc); } catch { /* illisible : à reconnecter */ }
  const res = refresh ? await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ refresh_token: refresh, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, grant_type: "refresh_token" }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null) : null;
  const j = res ? ((await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string }) : {};
  if (j.access_token) {
    tokens.set(c.userId, { from: c.refreshTokenEnc, token: j.access_token, until: Date.now() + Math.max(60, (j.expires_in ?? 3600) - 600) * 1000 });
    if (c.errorAt) await db.update(googleCalendarConnections).set({ errorAt: null }).where(eq(googleCalendarConnections.userId, c.userId));
    return j.access_token;
  }
  console.error("[google] accès refusé :", res?.status ?? "réseau", j.error ?? "");
  // Une panne de réseau n'est pas un refus : on ne demande de se reconnecter que si Google le dit.
  if (!refresh || j.error === "invalid_grant" || j.error === "unauthorized_client") await refused(c);
  return null;
}
async function refused(c: Connection) {
  tokens.delete(c.userId);
  // Un seul essai pose la marque : la personne n'est prévenue qu'une fois par coupure, même si plusieurs envois échouent ensemble.
  const [first] = await db.update(googleCalendarConnections).set({ errorAt: new Date() }).where(and(eq(googleCalendarConnections.userId, c.userId), eq(googleCalendarConnections.refreshTokenEnc, c.refreshTokenEnc), isNull(googleCalendarConnections.errorAt))).returning({ u: googleCalendarConnections.userId });
  if (first) await tellExpired(c.userId);
}

/** « Reconnectez votre agenda » : dans la cloche et sur le téléphone, dans l'entreprise où l'agenda sert (la sienne d'abord). */
async function tellExpired(userId: string) {
  const mine = await db.select({ id: businesses.id }).from(members).innerJoin(businesses, eq(businesses.id, members.businessId))
    .where(and(eq(members.userId, userId), eq(members.status, "active"), isNull(businesses.deletedAt)))
    .orderBy(desc(sql`exists (select 1 from ${appointments} where ${appointments.memberId} = ${members.id} and ${appointments.startsAt} > now())`), desc(members.isOwner));
  for (const b of mine) {
    if (!(await businessHas(b.id, "googleCalendar"))) continue;
    await recordAppNotifications([userId], { kind: "connection", title: "Votre Google Agenda est déconnecté", body: "Vos rendez-vous n'y sont plus ajoutés. Ouvrez cette notification pour le reconnecter.", url: "/app/reglages/integrations", businessId: b.id });
    return;
  }
}

/** Connexion Google Agenda d'une personne, vérifiée auprès de Google. Rien : pas connectée. */
export async function calendarConnection(userId: string): Promise<{ email: string; broken: boolean } | null> {
  const [c] = await db.select().from(googleCalendarConnections).where(eq(googleCalendarConnections.userId, userId));
  if (!c) return null;
  if (!googleConfigured()) return { email: c.googleEmail, broken: false };
  if (await accessToken(c)) return { email: c.googleEmail, broken: false };
  const [now] = await db.select({ errorAt: googleCalendarConnections.errorAt }).from(googleCalendarConnections).where(eq(googleCalendarConnections.userId, userId));
  return { email: c.googleEmail, broken: !!now?.errorAt };
}

export async function saveCalendarConnection(userId: string, email: string, refreshToken: string, scope: string | undefined) {
  const values = { googleEmail: email, refreshTokenEnc: encrypt(refreshToken)!, scope: scope ?? null, connectedAt: new Date(), errorAt: null };
  await db.insert(googleCalendarConnections).values({ userId, ...values }).onConflictDoUpdate({ target: googleCalendarConnections.userId, set: values });
}

export async function disconnectCalendar(userId: string) {
  const [c] = await db.select().from(googleCalendarConnections).where(eq(googleCalendarConnections.userId, userId));
  if (!c) return;
  const refresh = decrypt(c.refreshTokenEnc);
  if (refresh) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refresh)}`, { method: "POST" }).catch(() => {});
  await db.delete(googleCalendarConnections).where(eq(googleCalendarConnections.userId, userId));
}

/** Connexion Google Agenda du praticien d'un RDV (s'il en a une et que le forfait le permet). */
async function connectionForMember(memberId: string | null) {
  if (!memberId || !googleConfigured()) return null;
  const [row] = await db
    .select({ c: googleCalendarConnections, businessId: members.businessId })
    .from(members)
    .innerJoin(googleCalendarConnections, eq(googleCalendarConnections.userId, members.userId))
    .where(eq(members.id, memberId));
  if (!row || !(await businessHas(row.businessId, "googleCalendar"))) return null;
  return row.c;
}

const api = (token: string, path: string, init: RequestInit = {}) =>
  fetch(`https://www.googleapis.com/calendar/v3${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) }, signal: AbortSignal.timeout(6000) });

/** Connexion refusée par Google lors du dernier essai (lecture simple, sans appeler Google). */
export async function googleExpired(userId: string) {
  const [c] = await db.select({ errorAt: googleCalendarConnections.errorAt }).from(googleCalendarConnections).where(eq(googleCalendarConnections.userId, userId));
  return !!c?.errorAt;
}

export type SyncResult = "ok" | "off" | "reconnect" | "error";

/**
 * Crée, met à jour ou supprime l'événement Google d'un RDV selon son état. Jamais bloquant.
 * L'événement ne contient que le nom du client et la prestation (pas de notes ni de dossier).
 */
export async function syncAppointmentToGoogle(appointmentId: string): Promise<SyncResult> {
  if (isStaging()) return "off"; // version de test : jamais dans les vrais agendas
  try {
    const [row] = await db
      .select({ a: appointments, bizName: businesses.name, tz: businesses.timezone })
      .from(appointments)
      .innerJoin(businesses, eq(businesses.id, appointments.businessId))
      .where(eq(appointments.id, appointmentId));
    if (!row || row.a.kind !== "appointment") return "off";
    const conn = await connectionForMember(row.a.memberId);
    if (!conn) return "off";
    const token = await accessToken(conn);
    if (!token) return "reconnect";
    const a = row.a;
    if (a.status === "cancelled") {
      if (!a.googleEventId) return "ok";
      const res = await api(token, `/calendars/primary/events/${encodeURIComponent(a.googleEventId)}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404 && res.status !== 410) return await failed(res, conn);
      await db.update(appointments).set({ googleEventId: null }).where(eq(appointments.id, a.id));
      return "ok";
    }
    // Identifiant tiré de celui du rendez-vous : deux envois au même moment ne font jamais deux événements.
    const id = a.googleEventId ?? a.id.replace(/-/g, "");
    const event = {
      status: "confirmed",
      summary: `RDV – ${a.contactName ?? "Client"}${a.serviceName ? ` · ${a.serviceName}` : ""}`,
      description: [a.contactPhone ? `Téléphone : ${a.contactPhone}` : null, a.status === "pending" ? "En attente de confirmation" : null, `${appUrl()}/app/agenda/rdv/${a.id}`].filter(Boolean).join("\n"),
      start: { dateTime: a.startsAt.toISOString(), timeZone: row.tz },
      end: { dateTime: a.endsAt.toISOString(), timeZone: row.tz },
      source: { title: row.bizName, url: `${appUrl()}/app/agenda/rdv/${a.id}` },
      extendedProperties: { private: { branshee: a.id } },
    };
    const put = () => api(token, `/calendars/primary/events/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(event) });
    let res = a.googleEventId ? await put() : null;
    if (!res || res.status === 404 || res.status === 410) {
      res = await api(token, "/calendars/primary/events", { method: "POST", body: JSON.stringify({ ...event, id }) });
      if (res.status === 409) res = await put();
    }
    if (!res.ok) return await failed(res, conn);
    if (a.googleEventId !== id) await db.update(appointments).set({ googleEventId: id }).where(eq(appointments.id, a.id));
    return "ok";
  } catch (e) {
    console.error("[google] synchronisation :", e instanceof Error ? e.message : e);
    return "error";
  }
}

/** Refus de l'agenda : noté dans les journaux ; accès retiré ou droit « agenda » non coché = à reconnecter. */
async function failed(res: Response, conn: Connection): Promise<SyncResult> {
  const j = (await res.json().catch(() => ({}))) as { error?: { errors?: { reason?: string }[] } };
  const reason = j.error?.errors?.[0]?.reason ?? "";
  console.error("[google] agenda refusé :", res.status, reason);
  if (res.status === 401 || reason === "insufficientPermissions") { await refused(conn); return "reconnect"; }
  return "error";
}

const mineIn = (userId: string) => and(eq(members.userId, userId), eq(members.status, "active"), isNull(businesses.deletedAt), eq(appointments.kind, "appointment"), ne(appointments.status, "cancelled"));

/** Rendez-vous de la personne, à venir et passés, dans toutes ses entreprises. */
export async function myAppointmentCounts(userId: string) {
  const [r] = await db
    .select({ upcoming: sql<number>`count(*) filter (where ${appointments.endsAt} > now())::int`, past: sql<number>`count(*) filter (where ${appointments.endsAt} <= now())::int` })
    .from(appointments).innerJoin(members, eq(members.id, appointments.memberId)).innerJoin(businesses, eq(businesses.id, appointments.businessId))
    .where(mineIn(userId));
  return { upcoming: r?.upcoming ?? 0, past: r?.past ?? 0 };
}

/** Envoie les rendez-vous déjà pris : ceux à venir d'abord, puis (sur demande) les passés, du plus récent au plus ancien. */
export async function pushToGoogle(userId: string, past: boolean) {
  const rows = await db
    .select({ id: appointments.id })
    .from(appointments).innerJoin(members, eq(members.id, appointments.memberId)).innerJoin(businesses, eq(businesses.id, appointments.businessId))
    .where(and(mineIn(userId), past ? undefined : gt(appointments.endsAt, new Date())))
    .orderBy(desc(sql`${appointments.endsAt} > now()`), desc(appointments.startsAt))
    .limit(1000);
  for (const r of rows) if ((await syncAppointmentToGoogle(r.id)) === "reconnect") return;
}

/** Toutes les 15 minutes : rattrape les rendez-vous pris depuis la connexion et que Google n'a pas reçus. */
export async function retryGoogleSync(): Promise<number> {
  if (!googleConfigured() || isStaging()) return 0;
  const rows = await db
    .select({ id: appointments.id })
    .from(appointments).innerJoin(members, eq(members.id, appointments.memberId)).innerJoin(businesses, eq(businesses.id, appointments.businessId))
    .innerJoin(googleCalendarConnections, eq(googleCalendarConnections.userId, members.userId))
    .where(and(isNull(businesses.deletedAt), isNull(googleCalendarConnections.errorAt), eq(appointments.kind, "appointment"), ne(appointments.status, "cancelled"), isNull(appointments.googleEventId), gt(appointments.startsAt, new Date()),
      sql`${appointments.createdAt} > coalesce(${googleCalendarConnections.connectedAt}, now() - interval '7 days')`, sql`${appointments.createdAt} < now() - interval '3 minutes'`))
    .limit(50);
  let n = 0;
  for (const r of rows) if ((await syncAppointmentToGoogle(r.id)) === "ok") n++;
  return n;
}

/** Chaque jour : une connexion que Google n'accepte plus est repérée avant le prochain rendez-vous. */
export async function checkGoogleConnections(): Promise<number> {
  if (!googleConfigured() || isStaging()) return 0;
  const all = await db.select().from(googleCalendarConnections).where(isNull(googleCalendarConnections.errorAt));
  let bad = 0;
  for (const c of all) if (!(await accessToken(c))) bad++;
  return bad;
}

/**
 * Plages occupées dans les agendas Google des praticiens (événements personnels) : elles bloquent
 * la réservation en ligne. Les événements créés par Branshee sont ignorés (déjà comptés).
 */
export async function googleBusy(memberIds: string[], from: Date, to: Date): Promise<{ memberId: string; start: Date; end: Date }[]> {
  if (!googleConfigured() || !memberIds.length) return [];
  const rows = await db
    .select({ memberId: members.id, businessId: members.businessId, c: googleCalendarConnections })
    .from(members)
    .innerJoin(googleCalendarConnections, eq(googleCalendarConnections.userId, members.userId))
    .where(and(inArray(members.id, memberIds), isNotNull(members.userId)));
  const out: { memberId: string; start: Date; end: Date }[] = [];
  await Promise.all(
    rows.map(async (r) => {
      if (!(await businessHas(r.businessId, "googleCalendar"))) return;
      const token = await accessToken(r.c);
      if (!token) return;
      // Seulement les heures : ni titre, ni description, ni invités (engagement de la politique de confidentialité).
      const res = await api(token, `/calendars/primary/events?${new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: "true", maxResults: "250", fields: "items(status,transparency,start,end,extendedProperties/private)" })}`).catch(() => null);
      if (!res?.ok) return;
      const data = (await res.json()) as { items?: { start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string }; transparency?: string; status?: string; extendedProperties?: { private?: Record<string, string> } }[] };
      for (const ev of data.items ?? []) {
        if (ev.status === "cancelled" || ev.transparency === "transparent" || ev.extendedProperties?.private?.branshee) continue;
        const start = ev.start?.dateTime ?? (ev.start?.date ? `${ev.start.date}T00:00:00` : null);
        const end = ev.end?.dateTime ?? (ev.end?.date ? `${ev.end.date}T00:00:00` : null);
        if (start && end) out.push({ memberId: r.memberId, start: new Date(start), end: new Date(end) });
      }
    }),
  );
  return out;
}
