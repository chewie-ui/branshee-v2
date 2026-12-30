"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, FolderKanban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { colorClass } from "@/lib/projects";
import { acceptProjectInvite, leaveSharedProject } from "@/server/actions/project-guests";
import type { SharedProject } from "@/server/project-guests";

/** Les projets où l'on m'a invité. */
export function SharedProjects({ projects }: { projects: SharedProject[] }) {
  const t = useT();
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {projects.map((p) => (
        <li key={p.id}>
          <a href={`/projets-partages/${p.id}`} className="group flex h-full items-center gap-3 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <span className={cn("size-3 shrink-0 rounded-full", colorClass(p.color))} aria-hidden="true" />
            <span className="min-w-0 flex-1"><span className="block font-semibold break-words">{p.name}</span><span className="block text-sm text-muted">{t("Avec {name}", { name: p.business })} · {p.done}/{p.tasks} {t("tâches")}</span></span>
            <ArrowRight className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent" aria-hidden="true" />
          </a>
        </li>
      ))}
    </ul>
  );
}

export function AcceptInvite({ token }: { token: string }) {
  const t = useT();
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <Button className="mt-6 w-full" loading={pending} icon={<FolderKanban className="size-5" aria-hidden="true" />} onClick={() => start(async () => { const r = await acceptProjectInvite(token).catch(() => ({ ok: false as const, error: "Action impossible. Vérifiez votre connexion." })); if (r.ok) window.location.assign(r.url ?? "/projets-partages"); else setErr(r.error); })}>{t("Rejoindre le projet")}</Button>
      {err ? <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{t(err)}</p> : null}
    </>
  );
}

/** Revenir sur l'onglet relit le projet : l'autre a peut-être avancé. */
export function RefreshOnFocus() {
  const router = useRouter();
  useEffect(() => { const f = () => { if (document.visibilityState === "visible") router.refresh(); }; document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, [router]);
  return null;
}

/** L'invité découvre Skydev : son propre espace, à un clic. */
export function OwnSpaceCard() {
  const t = useT();
  return (
    <section className="mt-10 rounded-2xl border border-accent/30 bg-accent-soft p-6">
      <h2 className="text-lg font-semibold">{t("Et vos projets à vous ?")}</h2>
      <p className="mt-1 max-w-prose text-sm text-muted">{t("Créez votre espace Skydev : tâches, rendez-vous, devis, factures et clients au même endroit. Le premier mois est offert, sans carte bancaire.")}</p>
      <Link href="/bienvenue?mode=creer" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-foreground hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">{t("Créer mon espace")}<ArrowRight className="size-4" aria-hidden="true" /></Link>
    </section>
  );
}

export function LeaveProject({ projectId }: { projectId: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="mt-8 min-h-11 text-sm text-muted underline underline-offset-4 hover:text-text">{t("Quitter ce projet")}</button>
      <ConfirmDialog open={open} title={t("Quitter ce projet ?")} confirmLabel={t("Quitter")} danger loading={pending} onCancel={() => setOpen(false)} onConfirm={() => start(async () => { const r = await leaveSharedProject(projectId).catch(() => null); if (r?.ok) window.location.assign(r.url ?? "/projets-partages"); else setOpen(false); })}>{t("Vous ne le verrez plus. Pour y revenir, il faudra une nouvelle invitation.")}</ConfirmDialog>
    </>
  );
}
