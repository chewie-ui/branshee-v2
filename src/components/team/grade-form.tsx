"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Crown, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { PERMISSIONS, type Permissions } from "@/lib/permissions";
import { deleteGrade, saveGrade, type TeamState } from "@/server/actions/team";
import { submitKeepingValues } from "@/lib/form";
import { useT } from "@/components/app-locale";

export function GradeForm({ id, name, permissions, isBuiltIn, apps }: { id: string | null; name: string; permissions: Permissions; isBuiltIn: boolean; apps?: { id: string; name: string; on: boolean; needsAdmin: boolean }[] }) {
  const t = useT();
  const [state, action, pending] = useActionState<TeamState, FormData>(saveGrade.bind(null, id), undefined);
  const [confirm, setConfirm] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const perms = permissions as Record<string, Record<string, boolean>>;
  const formRef = useRef<HTMLFormElement>(null);
  // Les applications de ce grade : un interrupteur par application installée. Allumer une application donne aussi les droits pour s'en servir.
  const [on, setOn] = useState<Set<string>>(() => new Set((apps ?? []).filter((a) => a.on).map((a) => a.id)));
  const toggle = (id: string) => setOn((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  /** « Tout gérer comme le patron » : toutes les permissions et toutes les applications. */
  const everything = () => {
    formRef.current?.querySelectorAll<HTMLInputElement>('input[type=checkbox][data-perm]').forEach((i) => (i.checked = true));
    setOn(new Set((apps ?? []).map((a) => a.id)));
  };

  return (
    <form ref={formRef} onSubmit={submitKeepingValues(action)} className="space-y-6" noValidate>
      {state?.error ? <p className="rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">{state.error}</p> : null}
      <Card className="p-5">
        <Field label={t("Nom du grade")} htmlFor="name" error={state?.fieldErrors?.name}>
          <Input id="name" name="name" defaultValue={name} maxLength={40} className="sm:max-w-sm" />
        </Field>
      </Card>

      {apps ? (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-start gap-3 border-b border-border px-5 py-4">
            <div className="flex-1">
              <h2 className="text-base font-semibold">{t("Les applications de ce grade")}</h2>
              <p className="mt-0.5 text-sm text-muted">{t("Activez les applications accessibles à ce grade et désactivez les autres. Seules les applications de votre entreprise sont listées.")}</p>
            </div>
            <Button type="button" size="sm" variant="secondary" icon={<Crown className="size-4" aria-hidden="true" />} onClick={everything}>{t("Tout gérer comme le patron")}</Button>
          </div>
          <fieldset className="px-5 py-4">
            <legend className="sr-only">{t("Apps accessibles")}</legend>
            <input type="hidden" name="appMode" value="some" />
            <ul className="grid gap-2 sm:grid-cols-2">
              {apps.map((a) => {
                const isOn = on.has(a.id);
                return (
                  <li key={a.id}>
                    <label className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 transition-colors duration-150 ${isOn ? "border-accent/40 bg-accent-soft" : "border-border hover:border-border-strong"}`}>
                      <input type="checkbox" name={`app.${a.id}`} checked={isOn} onChange={() => toggle(a.id)} className="sr-only" role="switch" aria-checked={isOn} />
                      <span aria-hidden="true" className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-150 ${isOn ? "bg-accent" : "bg-border-strong"}`}><span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform duration-150 ${isOn ? "translate-x-5" : "translate-x-0.5"}`} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{a.name}</span>
                        <span className="block text-xs text-muted">{isOn ? (a.needsAdmin ? t("Demande aussi un droit à cocher plus bas") : t("Visible pour ce grade")) : t("Cachée")}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-xs text-muted">{t("Une application activée est visible par ce grade, avec les droits nécessaires pour l'utiliser. Pour une seule personne : ouvrez sa fiche dans Employés.")}</p>
          </fieldset>
        </Card>
      ) : null}

      <details className="group" open={!apps}>
      <summary className="mb-3 cursor-pointer list-none text-sm font-medium text-accent hover:underline [&::-webkit-details-marker]:hidden">{apps ? t("Réglages avancés : ce que ce grade peut faire dans chaque application") : null}</summary>
      <Card className="overflow-hidden">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold">Permissions</h2>
          <p className="mt-0.5 text-sm text-muted">{t("Ce que les membres de ce grade peuvent faire. Les sections non autorisées disparaissent de leur menu.")}</p>
        </div>
        <div className="divide-y divide-border">
          {Object.entries(PERMISSIONS).map(([domain, def]) => (
            <fieldset key={domain} className="grid grid-cols-1 gap-3 px-5 py-4 sm:grid-cols-[200px_1fr]">
              <legend className="contents">
                <span className="text-sm font-semibold">{t(def.label)}</span>
              </legend>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {Object.entries(def.actions).map(([action, label]) => (
                  <label key={action} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" data-perm name={`${domain}.${action}`} defaultChecked={perms[domain]?.[action] === true} className="size-4 accent-[var(--accent)]" />
                    {label as string}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      </Card>
      </details>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
        {id && !isBuiltIn ? (
          confirm ? (
            <div className="flex flex-wrap items-center gap-2 sm:mr-auto">
              <span className="text-sm text-danger">{t("Supprimer ce grade ?")}</span>
              <Button type="button" variant="ghost" size="sm" onClick={() => setConfirm(false)} disabled={deleting}>Non</Button>
              <Button type="button" variant="danger" size="sm" loading={deleting} onClick={() => startDelete(async () => { const r = await deleteGrade(id); if (!r.ok) setDeleteError(r.error ?? t("Erreur.")); })}>{t("Oui, supprimer")}</Button>
              {deleteError ? <span className="w-full text-sm text-danger" role="alert">{deleteError}</span> : null}
            </div>
          ) : (
            <Button type="button" variant="ghost" className="text-danger hover:text-danger sm:mr-auto" icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={() => setConfirm(true)}>{t("Supprimer le grade")}</Button>
          )
        ) : null}
        <div className="flex gap-2 sm:ml-auto">
          <Link href="/app/equipe/grades" className="inline-flex h-10 flex-1 items-center justify-center rounded-lg px-4 text-sm font-medium text-muted hover:bg-surface-muted hover:text-text sm:flex-none">{t("Annuler")}</Link>
          <Button type="submit" loading={pending} className="flex-1 sm:flex-none">{id ? t("Enregistrer") : t("Créer le grade")}</Button>
        </div>
      </div>
    </form>
  );
}
