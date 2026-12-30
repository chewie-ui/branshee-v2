"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { businesses, members, projectInvites, projectMembers, projects, projectTasks, users } from "@/db/schema";
import { absoluteUrl } from "@/lib/app-url";
import { rateLimit } from "@/server/auth/rate-limit";
import { getSessionUser } from "@/server/auth/session";
import { recordAppNotifications } from "@/server/app-notifications";
import { requireContext, type AppContext } from "@/server/context";
import { sendEmail } from "@/server/email/mailer";
import { emails } from "@/server/email/templates";
import { guestsOf, hashInvite, MAX_PROJECT_GUESTS } from "@/server/project-guests";
import { projectRights, seesProject } from "@/server/projects";
import { publishTodo } from "@/server/realtime";
import { pushTo } from "@/server/team-push";

type Result = { ok: true; message?: string; url?: string } | { ok: false; error: string };
export type GuestList = { guests: { id: string; name: string }[]; pending: { id: string; email: string | null; expiresAt: string }[] };
const DAYS = 14;
const refresh = (ctx: AppContext) => { revalidatePath("/app/projets", "layout"); revalidatePath("/app/taches", "layout"); void publishTodo(ctx.business.id); };

/** Un projet que je peux partager : le mien, ou n'importe lequel que je vois si je suis responsable. */
async function mine(projectId: string): Promise<{ ctx: AppContext; p: typeof projects.$inferSelect } | { error: string }> {
  const ctx = await requireContext(undefined, { app: "projets" });
  if (ctx.impersonating) return { error: "Action réservée au titulaire du compte (session de supervision)." };
  if (ctx.user.isDemo) return { error: "Les invitations ne sont pas disponibles dans la démo." };
  const [p] = z.uuid().safeParse(projectId).success ? await db.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.businessId, ctx.business.id), seesProject(ctx))) : [];
  if (!p) return { error: "Projet introuvable." };
  if (!projectRights(ctx).manage && p.createdByMemberId !== ctx.member.id) return { error: "Seul l'auteur du projet (ou le responsable) peut inviter quelqu'un." };
  return { ctx, p };
}

export async function projectGuests(projectId: string): Promise<({ ok: true } & GuestList) | { ok: false; error: string }> {
  const m = await mine(projectId);
  if ("error" in m) return { ok: false, error: m.error };
  const [guests, pending] = await Promise.all([
    guestsOf(m.p.id),
    db.select({ id: projectInvites.id, email: projectInvites.email, expiresAt: projectInvites.expiresAt }).from(projectInvites).where(and(eq(projectInvites.projectId, m.p.id), isNull(projectInvites.usedAt), gt(projectInvites.expiresAt, new Date()))).orderBy(desc(projectInvites.createdAt)),
  ]);
  return { ok: true, guests, pending: pending.map((i) => ({ ...i, expiresAt: i.expiresAt.toISOString() })) };
}

/** Une invitation = une personne, 14 jours. Avec une adresse, elle part par e-mail ; sans adresse, on reçoit le lien à envoyer soi-même. */
export async function inviteToProject(projectId: string, rawEmail: string): Promise<Result> {
  const m = await mine(projectId);
  if ("error" in m) return { ok: false, error: m.error };
  const { ctx, p } = m;
  const email = String(rawEmail ?? "").trim().toLowerCase();
  if (email && !z.email().safeParse(email).success) return { ok: false, error: "Cette adresse e-mail n'est pas valide." };
  if (email === ctx.user.email.toLowerCase()) return { ok: false, error: "C'est votre propre adresse." };
  if (!rateLimit(`project-invite:${ctx.user.id}`, 20, 3600_000).ok) return { ok: false, error: "Trop d'invitations en une heure. Réessayez plus tard." };
  const token = randomBytes(24).toString("base64url");
  const full = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`project-invite:${p.id}`}))`);
    const live = and(eq(projectInvites.projectId, p.id), isNull(projectInvites.usedAt), gt(projectInvites.expiresAt, new Date()));
    // Réinviter la même adresse remplace l'invitation précédente.
    if (email) await tx.delete(projectInvites).where(and(live, eq(projectInvites.email, email)));
    if ((await guestsOf(p.id)).length + (await tx.$count(projectInvites, live)) >= MAX_PROJECT_GUESTS) return true;
    await tx.insert(projectInvites).values({ businessId: ctx.business.id, projectId: p.id, createdByMemberId: ctx.member.id, tokenHash: hashInvite(token), email: email || null, expiresAt: new Date(Date.now() + DAYS * 86400_000) });
    return false;
  });
  if (full) return { ok: false, error: `${MAX_PROJECT_GUESTS} invités maximum par projet, invitations en attente comprises.` };
  const url = absoluteUrl(`/invitation/${token}`).toString();
  if (email) {
    const sent = await sendEmail({ ...emails.projectInvite({ inviter: ctx.user.name, project: p.name, businessName: ctx.business.name, url }), to: email, template: "project_invite", businessId: ctx.business.id }).catch(() => false);
    if (!sent) return { ok: true, url, message: "L'e-mail n'est pas parti. Envoyez vous-même ce lien :" };
    return { ok: true, url, message: `Invitation envoyée à ${email}.` };
  }
  return { ok: true, url, message: "Lien prêt. Il fonctionne pour une seule personne, pendant 14 jours." };
}

export async function cancelProjectInvite(projectId: string, inviteId: string): Promise<Result> {
  const m = await mine(projectId);
  if ("error" in m) return { ok: false, error: m.error };
  if (z.uuid().safeParse(inviteId).success) await db.delete(projectInvites).where(and(eq(projectInvites.id, inviteId), eq(projectInvites.projectId, m.p.id), isNull(projectInvites.usedAt)));
  return { ok: true, message: "Invitation annulée." };
}

/** L'invité perd l'accès tout de suite ; ses tâches ouvertes redeviennent à attribuer. */
export async function removeProjectGuest(projectId: string, memberId: string): Promise<Result> {
  const m = await mine(projectId);
  if ("error" in m) return { ok: false, error: m.error };
  if (!(await guestsOf(m.p.id)).some((g) => g.id === memberId)) return { ok: false, error: "Personne introuvable." };
  await db.transaction(async (tx) => {
    await tx.delete(projectMembers).where(and(eq(projectMembers.projectId, m.p.id), eq(projectMembers.memberId, memberId)));
    await tx.update(projectTasks).set({ assigneeMemberId: null }).where(and(eq(projectTasks.projectId, m.p.id), eq(projectTasks.assigneeMemberId, memberId), ne(projectTasks.status, "done")));
  });
  refresh(m.ctx);
  return { ok: true, message: "Cette personne n'a plus accès au projet." };
}

/** Accepter une invitation : le lien est la preuve, il ne sert qu'une fois. */
export async function acceptProjectInvite(token: string): Promise<Result> {
  const s = await getSessionUser();
  if (!s || s.user.isDemo) return { ok: false, error: "Connectez-vous d'abord." };
  if (s.impersonatedById) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const u = s.user, GONE = { ok: false as const, error: "Cette invitation n'est plus valable. Demandez un nouveau lien à la personne qui vous a invité." };
  if (!rateLimit(`project-accept:${u.id}`, 20, 3600_000).ok) return { ok: false, error: "Trop d'essais. Réessayez plus tard." };
  if (!/^[\w-]{20,64}$/.test(String(token))) return GONE;
  const r = await db.transaction(async (tx) => {
    const [i] = await tx.select({ i: projectInvites, name: projects.name, visibility: projects.visibility, author: projects.createdByMemberId }).from(projectInvites).innerJoin(projects, eq(projects.id, projectInvites.projectId)).innerJoin(businesses, eq(businesses.id, projectInvites.businessId)).where(and(eq(projectInvites.tokenHash, hashInvite(token)), isNull(projectInvites.usedAt), gt(projectInvites.expiresAt, new Date()), isNull(businesses.deletedAt))).for("update", { of: projectInvites });
    if (!i) return null;
    const [known] = await tx.select().from(members).where(and(eq(members.businessId, i.i.businessId), eq(members.userId, u.id)));
    const team = known?.status === "active";
    // Accès retiré par le responsable de l'entreprise : une invitation à un projet ne le rouvre pas.
    if (team && !known.isActive) return null;
    const inside = `/app/projets/${i.i.projectId}`;
    if (team && (i.visibility === "team" || i.author === known.id)) return { url: inside, joined: false as const };
    const memberId = known?.id ?? (await tx.insert(members).values({ businessId: i.i.businessId, userId: u.id, status: "guest", isActive: false, isBookable: false, displayName: u.fullName.slice(0, 80), joinedAt: new Date() }).returning({ id: members.id }))[0]!.id;
    if (known?.status === "rejected") await tx.update(members).set({ status: "guest", isActive: false, isBookable: false }).where(eq(members.id, known.id));
    await tx.insert(projectMembers).values({ projectId: i.i.projectId, memberId }).onConflictDoNothing();
    if (team && i.visibility === "private") await tx.update(projects).set({ visibility: "members" }).where(eq(projects.id, i.i.projectId));
    await tx.update(projectInvites).set({ usedAt: new Date(), usedByMemberId: memberId }).where(eq(projectInvites.id, i.i.id));
    const [host] = i.i.createdByMemberId ? await tx.select({ userId: members.userId }).from(members).where(eq(members.id, i.i.createdByMemberId)) : [];
    // Compte créé grâce à cette invitation : la personne qui invite en est le parrain, comme avec un lien de parrainage.
    if (host?.userId && host.userId !== u.id) await tx.update(users).set({ referredById: host.userId }).where(and(eq(users.id, u.id), isNull(users.referredById), gt(users.createdAt, i.i.createdAt)));
    return { url: team ? inside : `/projets-partages/${i.i.projectId}`, joined: true as const, host: host?.userId ?? null, project: i.name, projectId: i.i.projectId, businessId: i.i.businessId };
  });
  if (!r) return GONE;
  if (r.joined && r.host && r.host !== u.id) {
    const { host, project, projectId, businessId } = r;
    after(async () => {
      const n = { title: "Nouvelle personne sur votre projet", body: `${u.fullName} a rejoint « ${project} ».`, url: `/app/projets/${projectId}` };
      await recordAppNotifications([host], { kind: "todo", ...n, businessId });
      await pushTo(businessId, [host], n);
      await publishTodo(businessId);
    });
  }
  revalidatePath("/", "layout");
  return { ok: true, url: r.url };
}

/** Quitter un projet où l'on était invité. */
export async function leaveSharedProject(projectId: string): Promise<Result> {
  const s = await getSessionUser();
  if (!s || s.impersonatedById || !z.uuid().safeParse(projectId).success) return { ok: false, error: "Action impossible." };
  const ids = (await db.select({ id: members.id }).from(members).where(and(eq(members.userId, s.user.id), inArray(members.status, ["guest", "requested", "invited"])))).map((m) => m.id);
  if (ids.length) await db.transaction(async (tx) => {
    await tx.delete(projectMembers).where(and(eq(projectMembers.projectId, projectId), inArray(projectMembers.memberId, ids)));
    await tx.update(projectTasks).set({ assigneeMemberId: null }).where(and(eq(projectTasks.projectId, projectId), inArray(projectTasks.assigneeMemberId, ids), ne(projectTasks.status, "done")));
  });
  revalidatePath("/projets-partages", "layout");
  return { ok: true, url: "/projets-partages" };
}
