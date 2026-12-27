"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { useLeaveGuard } from "@/components/ui/unsaved-bar";
import { Button } from "@/components/ui/button";
import type { SettingsState } from "@/server/actions/settings";
import { submitKeepingValues } from "@/lib/form";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { useSheetDone } from "./rows";

type Action = (prev: SettingsState, fd: FormData) => Promise<SettingsState>;

/** Formulaire de réglages : sections, bouton Enregistrer et message de résultat. */
export function SettingsForm({ action, children }: { action: Action; children: (errors: Record<string, string>) => ReactNode }) {
  const t = useT();
  const [state, formAction, pending] = useActionState<SettingsState, FormData>(action, undefined);
  const [dirty, setDirty] = useState(false);
  // Enregistrement réussi : plus rien en attente.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.ok) setDirty(false);
  }
  useLeaveGuard(dirty);
  const done = useSheetDone();
  useEffect(() => { if (state?.ok) done(); }, [state, done]);
  return (
    <form onSubmit={submitKeepingValues(formAction)} onInput={() => setDirty(true)} onChange={() => setDirty(true)} className="space-y-6" noValidate>
      {children(state?.fieldErrors ?? {})}
      {/* Collée en bas seulement quand il y a quelque chose à enregistrer : sinon elle recouvrait le contenu pour rien. */}
      <div data-save-bar className={cn("-mx-4 flex flex-col-reverse gap-3 px-4 py-3 sm:mx-0 sm:flex-row sm:items-center sm:justify-end sm:px-0", dirty && "sticky bottom-0 z-10 border-t border-border bg-background/95 backdrop-blur sm:bottom-20 sm:rounded-xl sm:border sm:bg-surface sm:px-5 sm:shadow-lg")}>
        {state?.error ? (
          <p className="text-sm text-danger sm:mr-auto" role="alert">{t(state.error)}</p>
        ) : dirty ? (
          <p className="flex items-center gap-2 text-sm font-medium sm:mr-auto" role="status"><span className="size-2 rounded-full bg-warning" aria-hidden="true" />{t("Modifications non enregistrées")}</p>
        ) : state?.ok ? (
          <p className="text-sm text-success sm:mr-auto" role="status">{t("Modifications enregistrées.")}</p>
        ) : null}
        <Button type="submit" loading={pending}>{t("Enregistrer")}</Button>
      </div>
    </form>
  );
}

export function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface">
      <header className="border-b border-border px-5 py-4">
        <h2 className="text-base font-semibold">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-muted">{description}</p> : null}
      </header>
      <div className="space-y-5 p-5">{children}</div>
    </section>
  );
}

export function Toggle({ name, label, description, defaultChecked }: { name: string; label: string; description?: string; defaultChecked: boolean }) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]" />
      <span>
        <span className="font-medium">{label}</span>
        {description ? <span className="block text-muted">{description}</span> : null}
      </span>
    </label>
  );
}
