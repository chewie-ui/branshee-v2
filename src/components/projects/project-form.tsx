"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Lock, UserRound, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { COLOR_LABELS, PROJECT_COLORS, type ProjectColor } from "@/lib/projects";
import { saveProject } from "@/server/actions/projects";
import type { ProjectCard } from "@/server/projects";
import { useT } from "@/components/app-locale";

export type CustomerOption = { id: string; name: string };

/** Fenêtre « Nouveau projet » / « Modifier le projet ». */
export function ProjectDialog({ project, customers, canManage, team, me, onClose, onDone, onCreated }: { project: ProjectCard | null; customers: CustomerOption[]; /** Client, tarif et budget : réservés à qui gère les factures. */ canManage: boolean; team: { id: string; name: string }[]; me: string; onClose: () => void; onDone: (text: string) => void; /** Créé depuis une tâche : on reste sur la page. */ onCreated?: (id: string) => void }) {
  const t = useT();
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  const [f, setF] = useState({
    name: project?.name ?? "",
    description: project?.description ?? "",
    customerId: project?.customerId ?? "",
    color: project?.color ?? "indigo",
    rate: project?.hourlyRateCents ? String(project.hourlyRateCents / 100).replace(".", ",") : "",
    budgetHours: project?.budgetMinutes ? String(Math.round((project.budgetMinutes / 60) * 100) / 100).replace(".", ",") : "",
    deadline: project?.deadline ?? "",
    visibility: (project?.visibility ?? "team") as "team" | "members" | "private",
    memberIds: project?.memberIds ?? [],
  });
  const author = project ? project.createdBy : me;
  // Les invités extérieurs se gèrent avec « Inviter », pas ici.
  const others = team.filter((p) => p.id !== author && !project?.guests.some((g) => g.id === p.id));
  const more = !!project && !!(project.customerId || project.hourlyRateCents || project.budgetMinutes || project.deadline || project.description);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("input")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      setError(null);
      const r = await saveProject({ ...f, id: project?.id }).catch(() => ({ ok: false as const, error: t("Envoi impossible. Vérifiez votre connexion et réessayez.") }));
      if (!r.ok) return setError(r.error);
      onDone(r.message ?? t("Enregistré."));
      if (!project && r.id && onCreated) onCreated(r.id);
      else if (!project && r.url) router.push(r.url);
    });
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="pj-title">
      <button type="button" className="absolute inset-0 bg-black/30" aria-label={t("Fermer")} tabIndex={-1} onClick={onClose} />
      <form ref={ref} onSubmit={submit} className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border bg-surface p-6 shadow-xl sm:rounded-2xl" noValidate>
        <h2 id="pj-title" className="text-lg font-semibold">{project ? t("Modifier le projet") : t("Nouveau projet")}</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label={t("Nom du projet")} htmlFor="pj-name" className="sm:col-span-2"><Input id="pj-name" value={f.name} onChange={set("name")} maxLength={120} placeholder={t("Ex. : Rénovation cuisine Dupont")} required /></Field>
          <div className="sm:col-span-2">
            <p className="text-sm font-medium" id="pj-color">Couleur</p>
            <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-labelledby="pj-color">
              {Object.entries(PROJECT_COLORS).map(([c, cls]) => (
                <button key={c} type="button" role="radio" aria-checked={f.color === c} aria-label={t(COLOR_LABELS[c as ProjectColor])} onClick={() => setF((s) => ({ ...s, color: c }))} className={cn("size-8 rounded-full ring-offset-2 ring-offset-surface", cls, f.color === c ? "ring-2 ring-text" : "hover:ring-2 hover:ring-border-strong")} />
              ))}
            </div>
          </div>
          <fieldset className="sm:col-span-2">
            <legend className="text-sm font-medium">{t("Qui voit ce projet ?")}</legend>
            <div className="mt-2 grid gap-2">
              {([["team", t("Toute l'équipe"), Users], ["members", t("Certaines personnes"), UserRound], ["private", t("Moi uniquement"), Lock]] as const).map(([k, l, Icon]) => (
                <label key={k} className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 text-sm font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent", f.visibility === k ? "border-accent bg-accent-soft" : "border-border hover:border-border-strong")}>
                  <input type="radio" name="pj-vis" className="sr-only" checked={f.visibility === k} onChange={() => setF((s) => ({ ...s, visibility: k }))} />
                  <Icon className="size-4 shrink-0" aria-hidden="true" />{k === "private" && project && author !== me ? t("Son auteur uniquement") : l}
                </label>
              ))}
            </div>
            {f.visibility === "members" ? (
              others.length ? (
                <div className="mt-2 grid gap-1 sm:grid-cols-2">
                  {others.map((p) => <label key={p.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm hover:bg-surface-muted"><input type="checkbox" className="size-5" checked={f.memberIds.includes(p.id)} onChange={(e) => setF((s) => ({ ...s, memberIds: e.target.checked ? [...s.memberIds, p.id] : s.memberIds.filter((x) => x !== p.id) }))} />{p.name}</label>)}
                </div>
              ) : <p className="mt-2 text-sm text-muted">{t("Ajoutez d'abord des collègues dans l'application Employés.")}</p>
            ) : null}
          </fieldset>
          <details open={more} className="group sm:col-span-2">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg text-sm font-medium text-accent focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden"><ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />{t(canManage ? "Client, tarif et échéance (facultatif)" : "Échéance et description (facultatif)")}</summary>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {canManage ? <>
          <Field label={t("Client")} htmlFor="pj-customer" className="sm:col-span-2">
            <Select id="pj-customer" value={f.customerId} onChange={set("customerId")}>
              <option value="">{t("Pas de client (projet interne)")}</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label={t("Tarif horaire (€ HTVA)")} htmlFor="pj-rate" hint={t("Pour facturer le temps passé")}><Input id="pj-rate" inputMode="decimal" value={f.rate} onChange={set("rate")} placeholder="0" /></Field>
          <Field label={t("Budget (heures)")} htmlFor="pj-budget" hint="Facultatif"><Input id="pj-budget" inputMode="decimal" value={f.budgetHours} onChange={set("budgetHours")} /></Field>
              </> : null}
          <Field label="Échéance" htmlFor="pj-deadline"><Input id="pj-deadline" type="date" value={f.deadline} onChange={set("deadline")} /></Field>
          <Field label={t("Description (facultatif)")} htmlFor="pj-desc" className="sm:col-span-2"><Textarea id="pj-desc" rows={3} value={f.description} onChange={set("description")} maxLength={1000} /></Field>
            </div>
          </details>
        </div>
        {error ? <p className="mt-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{error}</p> : null}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>{t("Annuler")}</Button>
          <Button type="submit" loading={pending}>{project ? t("Enregistrer") : t("Créer le projet")}</Button>
        </div>
      </form>
    </div>
  );
}
