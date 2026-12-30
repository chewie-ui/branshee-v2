"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, count, eq, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { appGrants, APPS } from "@/lib/apps";
import { activityLogs, grades, members, users } from "@/db/schema";
import { gradeWithin, NO_PERMISSIONS, PERMISSIONS, type Permissions } from "@/lib/permissions";
import { requireContext, type AppContext } from "@/server/context";
import { sendEmail } from "@/server/email/mailer";
import { businessHas, collaboratorUsage, planRefusal } from "@/server/plan";
import { brandOrigin, syncSkydevUsers } from "@/server/billing";
import { businessBrand } from "@/server/brand";
import { emails } from "@/server/email/templates";
import { savePublicImage } from "@/server/storage";

export type TeamState = { error?: string; fieldErrors?: Record<string, string>; ok?: boolean } | undefined;

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const log = (ctx: AppContext, action: string, description: string) =>
  db.insert(activityLogs).values({ businessId: ctx.business.id, userId: ctx.user.id, actorName: ctx.user.name, action, description });

async function ownGrade(ctx: AppContext, gradeId: string) {
  if (!gradeId) return null;
  const [g] = await db.select({ id: grades.id }).from(grades).where(and(eq(grades.id, gradeId), eq(grades.businessId, ctx.business.id)));
  return g?.id ?? null;
}

/** Pas d'élévation : on ne donne un grade que si on a soi-même toutes ses permissions et ses apps. */
async function gradeError(ctx: AppContext, gradeId: string): Promise<string | null> {
  if (!gradeId || ctx.member.isOwner) return null;
  const [g] = await db.select({ permissions: grades.permissions, appAccess: grades.appAccess }).from(grades).where(and(eq(grades.id, gradeId), eq(grades.businessId, ctx.business.id)));
  if (!g) return null; // grade inconnu : ownGrade() le remplace par « aucun grade »
  return gradeWithin(g, { ...ctx, isOwner: ctx.member.isOwner }) ? null : "Vous ne pouvez pas donner un grade qui a plus de droits que le vôtre : demandez au titulaire.";
}

const addSchema = z.object({
  // Vide quand on invite par e-mail : la personne met son vrai nom en acceptant (voir acceptInvitation).
  displayName: z.string().max(80),
  email: z.union([z.literal(""), z.email({ message: "Email invalide." })]),
  roleLabel: z.string().max(60),
  gradeId: z.string(),
  isBookable: z.boolean(),
});

/** Email d'invitation, avec le lien de la marque de l'établissement (pro.skydev.be ou branshee.com). */
async function sendInvite(ctx: AppContext, email: string, hasAccount: boolean) {
  const appUrl = brandOrigin(businessBrand(ctx.business)).replace(/\/$/, "");
  const mail = emails.teamInvitation({ businessName: ctx.business.name, inviterName: ctx.user.name, hasAccount, url: hasAccount ? `${appUrl}/app/etablissements` : `${appUrl}/inscription?email=${encodeURIComponent(email)}` });
  await sendEmail({ ...mail, to: email, template: "team_invitation", businessId: ctx.business.id });
}

/** Ajoute un membre. Avec un e-mail, il est relié à son compte (existant ou créé plus tard). */
export async function addMember(_prev: TeamState, fd: FormData): Promise<TeamState> {
  const ctx = await requireContext("team.manage", { write: true, app: "employes" });
  if (ctx.impersonating) return { error: "Action réservée au titulaire du compte (session de supervision)." };
  const parsed = addSchema.safeParse({ displayName: str(fd, "displayName"), email: str(fd, "email").toLowerCase(), roleLabel: str(fd, "roleLabel"), gradeId: str(fd, "gradeId"), isBookable: fd.get("isBookable") === "on" });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: "Vérifiez les champs indiqués.", fieldErrors };
  }
  const v = parsed.data;
  // Sans e-mail, personne ne viendra remplir le nom : il faut l'indiquer ici.
  if (!v.email && v.displayName.trim().length < 2) return { error: "Vérifiez les champs indiqués.", fieldErrors: { displayName: "Sans e-mail, indiquez le nom de la personne." } };
  const seats = await collaboratorUsage(ctx.business.id);
  if (seats.used >= seats.max) {
    if (seats.trial) return { error: "L'ajout de membres n'est pas disponible pendant l'essai gratuit. Pour ajouter une personne, abonnez-vous (Réglages › Abonnement) : chaque membre de l'équipe est facturé." };
    return { error: seats.max === 0 ? "Sans abonnement, pas de collaborateurs : abonnez-vous (Réglages › Abonnement)." : `Votre abonnement comprend ${seats.max} collaborateur${seats.max > 1 ? "s" : ""}. Ajoutez une place dans Réglages › Abonnement.` };
  }

  let userId: string | null = null, guestId: string | null = null;
  if (v.email) {
    const [u] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${v.email}`);
    userId = u?.id ?? null;
    const [dup] = await db
      .select({ id: members.id, status: members.status })
      .from(members)
      .where(and(eq(members.businessId, ctx.business.id), userId ? eq(members.userId, userId) : sql`lower(${members.inviteEmail}) = ${v.email}`));
    // Déjà invité sur un projet : il garde ses tâches et entre dans l'équipe.
    if (dup?.status === "guest") guestId = dup.id;
    else if (dup) return { error: "Vérifiez les champs indiqués.", fieldErrors: { email: "Cette personne fait déjà partie de l'équipe." } };
  }

  const gErr = await gradeError(ctx, v.gradeId);
  if (gErr) return { error: "Vérifiez les champs indiqués.", fieldErrors: { gradeId: gErr } };

  const values = {
    businessId: ctx.business.id,
    userId,
    inviteEmail: v.email || null,
    // Avec un e-mail, la personne doit accepter l'invitation ; sans e-mail (membre sans compte), il est actif tout de suite.
    status: v.email ? ("invited" as const) : ("active" as const),
    isActive: true,
    gradeId: await ownGrade(ctx, v.gradeId),
    displayName: v.displayName.trim(),
    roleLabel: v.roleLabel || null,
    showRole: !!v.roleLabel,
    isBookable: v.isBookable,
    joinedAt: v.email ? null : new Date(),
  };
  if (guestId) await db.update(members).set({ ...values, displayName: values.displayName || undefined }).where(eq(members.id, guestId));
  else await db.insert(members).values(values);
  if (v.email) {
    await sendInvite(ctx, v.email, !!userId);
  }
  await log(ctx, "team.add", `Membre ajouté : ${v.displayName.trim() || v.email}`);
  await syncSkydevUsers(ctx.business.id).catch((e) => console.error("[billing] utilisateurs Skydev :", e));
  revalidatePath("/app/equipe");
  redirect("/app/equipe");
}

const updateSchema = z.object({
  displayName: z.string().min(2, "Indiquez un nom.").max(80),
  roleLabel: z.string().max(60),
  bio: z.string().max(500),
  showRole: z.boolean(),
  gradeId: z.string(),
  isBookable: z.boolean(),
  isActive: z.boolean(),
  timeOff: z.enum(["inherit", "yes", "no"]),
  customInfo: z.array(z.object({ label: z.string().min(1).max(40), value: z.string().min(1).max(160) })).max(8, "8 informations maximum."),
});

export async function updateMember(memberId: string, _prev: TeamState, fd: FormData): Promise<TeamState> {
  const ctx = await requireContext("team.manage", { write: true, app: "employes" });
  if (ctx.impersonating) return { error: "Action réservée au titulaire du compte (session de supervision)." };
  const [m] = await db.select().from(members).where(and(eq(members.id, z.uuid().parse(memberId)), eq(members.businessId, ctx.business.id)));
  if (!m) return { error: "Membre introuvable." };
  const parsed = updateSchema.safeParse({
    displayName: str(fd, "displayName"),
    roleLabel: str(fd, "roleLabel"),
    bio: str(fd, "bio"),
    showRole: fd.get("showRole") === "on",
    gradeId: str(fd, "gradeId"),
    isBookable: fd.get("isBookable") === "on",
    isActive: m.isOwner ? true : fd.get("isActive") === "on",
    timeOff: str(fd, "timeOff") || "inherit",
    customInfo: str(fd, "customInfo")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const i = l.indexOf(":");
        return i > 0 ? { label: l.slice(0, i).trim(), value: l.slice(i + 1).trim() } : { label: "Info", value: l };
      }),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: "Vérifiez les champs indiqués.", fieldErrors };
  }
  const v = parsed.data;
  // On ne peut pas retirer ses propres droits d'administration par erreur.
  if (m.id === ctx.member.id && !m.isOwner && v.gradeId !== (m.gradeId ?? "")) return { error: "Vous ne pouvez pas changer votre propre grade." };
  if (!m.isOwner && v.gradeId !== (m.gradeId ?? "")) {
    const gErr = await gradeError(ctx, v.gradeId);
    if (gErr) return { error: "Vérifiez les champs indiqués.", fieldErrors: { gradeId: gErr } };
  }

  await db
    .update(members)
    .set({
      displayName: v.displayName,
      roleLabel: v.roleLabel || null,
      bio: v.bio || null,
      showRole: v.showRole,
      gradeId: m.isOwner ? m.gradeId : await ownGrade(ctx, v.gradeId),
      isBookable: v.isBookable,
      isActive: v.isActive,
      canManageOwnTimeOff: v.timeOff === "inherit" ? null : v.timeOff === "yes",
      customInfo: v.customInfo,
    })
    .where(eq(members.id, m.id));
  await log(ctx, "team.update", `Membre modifié : ${v.displayName}`);
  if (v.isActive !== m.isActive) await syncSkydevUsers(ctx.business.id).catch((e) => console.error("[billing] utilisateurs Skydev :", e));
  revalidatePath("/app/equipe");
  return { ok: true };
}

export async function removeMember(memberId: string): Promise<{ ok: boolean; error?: string }> {
  // Permis même sans abonnement (lecture seule) : retirer des personnes fait baisser le prix avant de s'abonner.
  const ctx = await requireContext("team.manage", { write: true, app: "employes", allowLocked: true });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const [m] = await db.select().from(members).where(and(eq(members.id, z.uuid().parse(memberId)), eq(members.businessId, ctx.business.id)));
  if (!m) return { ok: false, error: "Membre introuvable." };
  if (m.isOwner) return { ok: false, error: "Le propriétaire ne peut pas être retiré." };
  if (m.id === ctx.member.id) return { ok: false, error: "Vous ne pouvez pas vous retirer vous-même." };
  // Ses RDV restent dans l'historique (le praticien y apparaît alors comme non renseigné).
  await db.delete(members).where(eq(members.id, m.id));
  await log(ctx, "team.remove", `Membre retiré : ${m.displayName}`);
  await syncSkydevUsers(ctx.business.id).catch((e) => console.error("[billing] utilisateurs Skydev :", e));
  revalidatePath("/app/equipe");
  redirect("/app/equipe");
}

export async function saveGrade(gradeId: string | null, _prev: TeamState, fd: FormData): Promise<TeamState> {
  {
    const c = await requireContext("grades.manage", { write: true, app: "employes" });
    if (c.impersonating) return { error: "Action réservée au titulaire du compte (session de supervision)." };
    if (!(await businessHas(c.business.id, "grades"))) return { error: await planRefusal(c.business.id, "Les grades sur mesure sont inclus dans le forfait Pro+.") };
  }
  const ctx = await requireContext("grades.manage", { write: true, app: "employes" });
  const name = str(fd, "name");
  if (name.length < 2 || name.length > 40) return { error: "Vérifiez les champs indiqués.", fieldErrors: { name: "Entre 2 et 40 caractères." } };

  const permissions = structuredClone(NO_PERMISSIONS) as Record<string, Record<string, boolean>>;
  for (const [domain, def] of Object.entries(PERMISSIONS)) {
    for (const action of Object.keys(def.actions)) permissions[domain]![action] = fd.get(`${domain}.${action}`) === "on";
  }

  // Skydev : apps accessibles (champ absent sur Branshee : on ne touche à rien).
  const mode = fd.get("appMode");
  const appAccess = mode === "some" ? APPS.filter((a) => a.id !== "reglages" && fd.get(`app.${a.id}`) === "on").map((a) => a.id) : null;
  const appSet = mode === "all" || mode === "some" ? { appAccess } : {};
  if (mode === "some" && !appAccess!.length) return { error: "Allumez au moins une application pour ce grade." };
  // Ouvrir une application à un grade lui donne aussi les droits pour s'en servir (sinon l'application resterait vide).
  if (appAccess) for (const id of appAccess) for (const k of appGrants(id)) { const [d, a] = k.split("."); permissions[d!]![a!] = true; }

  // Pas d'élévation : hors titulaire, on ne modifie pas son propre grade, et on ne donne que ce qu'on a soi-même.
  if (!ctx.member.isOwner) {
    const [me] = await db.select({ gradeId: members.gradeId }).from(members).where(eq(members.id, ctx.member.id));
    if (gradeId && me?.gradeId === gradeId) return { error: "Vous ne pouvez pas modifier votre propre grade : demandez au titulaire." };
    for (const [domain, acts] of Object.entries(permissions)) for (const [a, on] of Object.entries(acts)) if (on && !ctx.can(`${domain}.${a}` as never)) return { error: "Vous ne pouvez pas donner une permission que vous n'avez pas vous-même." };
    if (ctx.appAccess && "appAccess" in appSet && (!appAccess || appAccess.some((x) => !ctx.canApp(x)))) return { error: "Vous ne pouvez pas ouvrir des applications auxquelles vous n'avez pas accès." };
  }

  try {
    if (gradeId) {
      const updated = await db
        .update(grades)
        .set({ name, permissions: permissions as Permissions, ...appSet })
        .where(and(eq(grades.id, z.uuid().parse(gradeId)), eq(grades.businessId, ctx.business.id)))
        .returning({ id: grades.id });
      if (!updated.length) return { error: "Grade introuvable." };
    } else {
      await db.insert(grades).values({ businessId: ctx.business.id, name, permissions: permissions as Permissions, ...appSet });
    }
  } catch (e) {
    const err = e as { code?: string; cause?: { code?: string } };
    if (err.code === "23505" || err.cause?.code === "23505") return { error: "Vérifiez les champs indiqués.", fieldErrors: { name: "Un grade porte déjà ce nom." } };
    throw e;
  }
  await log(ctx, gradeId ? "grade.update" : "grade.create", `Grade ${gradeId ? "modifié" : "créé"} : ${name}`);
  revalidatePath("/app/equipe/grades");
  redirect("/app/equipe/grades");
}

/**
 * Supprime un grade. `reassignToGradeId` (application mobile) : donne d'abord ce grade aux membres concernés,
 * avec les mêmes garde-fous que la modification d'un membre (pas son propre grade, pas plus de droits que soi).
 */
export async function deleteGrade(gradeId: string, reassignToGradeId?: string): Promise<{ ok: boolean; error?: string; reassigned?: number }> {
  const ctx = await requireContext("grades.manage", { write: true, app: "employes" });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const id = z.uuid().parse(gradeId);
  const [g] = await db.select().from(grades).where(and(eq(grades.id, id), eq(grades.businessId, ctx.business.id)));
  if (!g) return { ok: false, error: "Grade introuvable." };
  if (g.isBuiltIn) return { ok: false, error: "Les grades intégrés ne peuvent pas être supprimés." };
  let reassigned = 0;
  if (reassignToGradeId) {
    const target = z.uuid().parse(reassignToGradeId);
    if (target === id) return { ok: false, error: "Choisissez un autre grade." };
    const [t] = await db.select({ permissions: grades.permissions, appAccess: grades.appAccess }).from(grades).where(and(eq(grades.id, target), eq(grades.businessId, ctx.business.id)));
    if (!t) return { ok: false, error: "Grade de remplacement introuvable." };
    if (!ctx.member.isOwner) {
      const [me] = await db.select({ gradeId: members.gradeId }).from(members).where(eq(members.id, ctx.member.id));
      if (me?.gradeId === id) return { ok: false, error: "Vous ne pouvez pas changer votre propre grade : demandez au titulaire." };
      if (!gradeWithin(t, { ...ctx, isOwner: ctx.member.isOwner })) return { ok: false, error: "Vous ne pouvez pas donner un grade qui a plus de droits que le vôtre : demandez au titulaire." };
    }
    reassigned = (await db.update(members).set({ gradeId: target }).where(and(eq(members.businessId, ctx.business.id), eq(members.gradeId, id))).returning({ id: members.id })).length;
  }
  const [{ n }] = await db.select({ n: count() }).from(members).where(eq(members.gradeId, id));
  if (n > 0) return { ok: false, error: `Ce grade est attribué à ${n} membre${n > 1 ? "s" : ""}. Changez-leur de grade d'abord.` };
  await db.delete(grades).where(eq(grades.id, id));
  await log(ctx, "grade.delete", `Grade supprimé : ${g.name}`);
  revalidatePath("/app/equipe/grades");
  redirect("/app/equipe/grades");
}

/**
 * Photo de profil d'un membre (équipe, page de réservation). Le responsable de l'équipe la change pour tous ;
 * chacun peut changer la sienne. Sans photo choisie, la photo de son compte s'affiche.
 */
export async function setMemberPhoto(memberId: string, fd: FormData): Promise<{ ok: boolean; url?: string | null; error?: string }> {
  const ctx = await requireContext(undefined, { app: "employes" });
  const id = z.uuid().safeParse(memberId);
  if (!id.success) return { ok: false, error: "Membre introuvable." };
  const self = id.data === ctx.member.id;
  if (!self && !ctx.can("team.manage")) return { ok: false, error: "Vous ne pouvez changer que votre propre photo." };
  const [m] = await db.select({ id: members.id, userId: members.userId, name: members.displayName }).from(members).where(and(eq(members.id, id.data), eq(members.businessId, ctx.business.id)));
  if (!m) return { ok: false, error: "Membre introuvable." };
  let url: string | null = null;
  if (fd.get("remove") !== "1") {
    const f = fd.get("photo");
    if (!(f instanceof File) || f.size === 0) return { ok: false, error: "Choisissez une image." };
    if (f.size > 5 * 1024 * 1024) return { ok: false, error: "Image trop lourde (5 Mo maximum)." };
    try {
      url = await savePublicImage(Buffer.from(await f.arrayBuffer()));
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "Image invalide." };
    }
  }
  await db.update(members).set({ photoUrl: url }).where(eq(members.id, m.id));
  await db.insert(activityLogs).values({ businessId: ctx.business.id, userId: ctx.user.id, actorName: ctx.user.name, action: "team.photo", description: `${url ? "Photo changée" : "Photo retirée"} : ${m.name}` });
  revalidatePath("/app/equipe", "layout");
  revalidatePath(`/${ctx.business.slug}`);
  // Sans photo d'équipe : celle du compte (par défaut).
  const [u] = !url && m.userId ? await db.select({ a: users.avatarUrl }).from(users).where(eq(users.id, m.userId)) : [];
  return { ok: true, url: url ?? u?.a ?? null };
}

/**
 * Membre ajouté sans e-mail : on lui donne un accès plus tard. Il garde sa fiche (agenda, horaires, rendez-vous).
 * Compte existant avec cette adresse vérifiée → relié tout de suite ; sinon il est relié quand il crée son compte
 * avec cette adresse et la confirme (voir linkInvitations). L'e-mail peut être changé ou retiré tant qu'il n'est pas relié.
 */
export async function setMemberAccessEmail(memberId: string, rawEmail: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const ctx = await requireContext("team.manage", { write: true, app: "employes" });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const id = z.uuid().safeParse(memberId);
  if (!id.success) return { ok: false, error: "Membre introuvable." };
  const [m] = await db.select().from(members).where(and(eq(members.id, id.data), eq(members.businessId, ctx.business.id)));
  if (!m || m.status !== "active") return { ok: false, error: "Membre introuvable." };
  if (m.userId) return { ok: false, error: "Ce membre a déjà son propre accès." };
  const email = rawEmail.trim().toLowerCase();
  if (!email) {
    await db.update(members).set({ inviteEmail: null }).where(eq(members.id, m.id));
    await log(ctx, "team.invite_cancel", `Invitation annulée : ${m.displayName}`);
    revalidatePath(`/app/equipe/${m.id}`);
    revalidatePath("/app/equipe");
    return { ok: true, message: "Invitation annulée." };
  }
  if (!z.email().safeParse(email).success) return { ok: false, error: "Email invalide." };
  const [dup] = await db.select({ id: members.id }).from(members).where(and(eq(members.businessId, ctx.business.id), sql`lower(${members.inviteEmail}) = ${email}`, sql`${members.id} <> ${m.id}`));
  const [u] = await db.select({ id: users.id, verified: users.emailVerifiedAt }).from(users).where(sql`lower(${users.email}) = ${email}`);
  const [inTeam] = u ? await db.select({ id: members.id }).from(members).where(and(eq(members.businessId, ctx.business.id), eq(members.userId, u.id))) : [];
  if (dup || inTeam) return { ok: false, error: "Cette adresse est déjà utilisée par un autre membre de l'équipe." };
  // Compte existant et confirmé : relié tout de suite (accès immédiat) ; sinon, relié à la création du compte.
  const linkNow = !!u?.verified;
  await db.update(members).set({ inviteEmail: email, ...(linkNow ? { userId: u!.id } : {}) }).where(eq(members.id, m.id));
  await sendInvite(ctx, email, !!u);
  await log(ctx, "team.invite", `Accès envoyé à ${m.displayName} (${email})`);
  await syncSkydevUsers(ctx.business.id).catch((e) => console.error("[billing] utilisateurs Skydev :", e));
  revalidatePath(`/app/equipe/${m.id}`);
  revalidatePath("/app/equipe");
  return { ok: true, message: linkNow ? `${m.displayName} a maintenant accès avec son compte (${email}).` : `Invitation envoyée à ${email}. ${m.displayName} aura accès dès qu'il aura créé son compte avec cette adresse.` };
}

/** Apps ouvertes à une personne en plus de son grade (null ou [] = juste celles de son grade). */
export async function setMemberApps(memberId: string, apps: string[]): Promise<{ ok: true } | { error: string }> {
  const ctx = await requireContext("team.manage", { write: true, app: "employes" });
  if (ctx.impersonating) return { error: "Action réservée au titulaire du compte (session de supervision)." };
  const id = z.uuid().safeParse(memberId);
  if (!id.success) return { error: "Personne introuvable." };
  const list = [...new Set(apps)].filter((a) => APPS.some((x) => x.id === a) && a !== "reglages");
  const [m] = await db.select({ isOwner: members.isOwner }).from(members).where(and(eq(members.id, id.data), eq(members.businessId, ctx.business.id)));
  if (!m) return { error: "Personne introuvable." };
  if (m.isOwner) return { error: "Le titulaire a déjà toutes les applications." };
  if (!ctx.member.isOwner) {
    if (id.data === ctx.member.id) return { error: "Vous ne pouvez pas modifier vos propres accès : demandez au titulaire." };
    if (list.some((a) => !ctx.canApp(a) || appGrants(a).some((k) => !ctx.can(k)))) return { error: "Vous ne pouvez pas ouvrir une application que vous n'avez pas vous-même." };
  }
  await db.update(members).set({ extraApps: list.length ? list : null }).where(eq(members.id, id.data));
  revalidatePath(`/app/equipe/${id.data}`);
  return { ok: true };
}

