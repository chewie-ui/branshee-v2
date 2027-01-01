"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarSearch, Check, Copy, MessageCircle, Share2, X } from "lucide-react";
import { useT } from "@/components/app-locale";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/field";
import { buildFreeSlots, loadFreeSlotsSetup, type FreeSlotsSetup } from "@/server/actions/free-slots";

/** « Places libres » : un message déjà écrit avec les prochains créneaux, à envoyer ou à publier. */
export function FreeSlotsButton({ member }: { /** Personne affichée dans l'agenda ("" = toute l'équipe). */ member: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" size="sm" icon={<CalendarSearch className="size-4" aria-hidden="true" />} onClick={() => setOpen(true)}>{t("Places libres")}</Button>
      {open ? <FreeSlotsDialog start={member} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function FreeSlotsDialog({ start, onClose }: { start: string; onClose: () => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [setup, setSetup] = useState<FreeSlotsSetup | null | undefined>(undefined);
  const [service, setService] = useState("");
  const [member, setMember] = useState("");
  /** undefined = calcul en cours ; null = plus de place. */
  const [message, setMessage] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => { box.current?.focus(); const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  useEffect(() => {
    let off = false;
    void loadFreeSlotsSetup().catch(() => null).then((s) => {
      if (off) return;
      // La première prestation de la personne affichée ; à défaut, la première tout court.
      const first = s?.services.find((x) => !start || x.memberIds.includes(start)) ?? s?.services[0];
      setSetup(s); setService(first?.id ?? ""); setMember(start && first?.memberIds.includes(start) ? start : "");
    });
    return () => { off = true; };
  }, [start]);
  useEffect(() => {
    if (!service) return;
    // Un choix plus récent rend cette réponse inutile.
    let off = false;
    void buildFreeSlots(service, member).catch(() => ({ ok: false as const, error: "Action impossible. Vérifiez votre connexion." })).then((r) => {
      if (off) return;
      setError(r.ok ? null : r.error); setMessage(r.ok ? r.message : null);
    });
    return () => { off = true; };
  }, [service, member]);

  const current = setup?.services.find((s) => s.id === service);
  const people = setup?.team.filter((m) => current?.memberIds.includes(m.id)) ?? [];
  const reset = () => { setMessage(undefined); setError(null); setCopied(false); };
  const copy = () => navigator.clipboard.writeText(message ?? "").then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => setError("La copie n'a pas marché. Sélectionnez le texte et copiez-le."));
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="free-title">
      <button type="button" className="absolute inset-0 bg-black/30" aria-label={t("Fermer")} tabIndex={-1} onClick={onClose} />
      <div ref={box} tabIndex={-1} className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border bg-surface p-6 shadow-xl outline-none sm:rounded-2xl">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="free-title" className="text-xl font-semibold">{t("Places libres")}</h2>
            <p className="mt-1 text-sm text-muted">{t("Un message déjà écrit, à envoyer à un client ou à mettre en story.")}</p>
          </div>
          <button type="button" onClick={onClose} className="-mt-1 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-muted" aria-label={t("Fermer")}><X className="size-5" aria-hidden="true" /></button>
        </div>
        {setup === undefined ? <div className="mt-5 h-56 animate-pulse rounded-2xl bg-surface-muted" /> : !setup?.services.length ? (
          <p className="mt-5 rounded-2xl bg-surface-muted p-5 text-center text-sm text-muted">{t("Ajoutez d'abord une prestation : ses créneaux libres s'afficheront ici.")}</p>
        ) : (
          <>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Prestation" htmlFor="free-service" className={people.length > 1 ? undefined : "sm:col-span-2"}>
                <Select id="free-service" value={service} onChange={(e) => { const s = setup.services.find((x) => x.id === e.target.value); reset(); setService(e.target.value); if (member && !s?.memberIds.includes(member)) setMember(""); }}>
                  {setup.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </Field>
              {people.length > 1 ? (
                <Field label="Avec" htmlFor="free-member">
                  <Select id="free-member" value={member} onChange={(e) => { reset(); setMember(e.target.value); }}>
                    <option value="">{t("Toute l'équipe")}</option>
                    {people.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </Select>
                </Field>
              ) : null}
            </div>
            <div aria-live="polite" className="mt-4">
              {message === undefined ? <div className="h-48 animate-pulse rounded-2xl bg-surface-muted" /> : message === null ? (error ? null : <p className="rounded-2xl bg-surface-muted p-5 text-center text-sm text-muted">{t("Plus aucune place dans les 14 prochains jours.")}</p>) : (
                <Field label="Votre message" htmlFor="free-message" hint="Vous pouvez le modifier avant de l'envoyer.">
                  <Textarea id="free-message" rows={8} value={message} onChange={(e) => setMessage(e.target.value)} className="text-base" />
                </Field>
              )}
            </div>
            {error ? <p className="mt-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{t(error)}</p> : null}
            {message ? (
              <>
                <Button type="button" className="mt-5 w-full" icon={copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />} onClick={copy}>{copied ? t("Copié") : t("Copier le message")}</Button>
                <div className="mt-2 flex gap-2">
                  <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-border-strong px-4 text-sm font-semibold hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent"><MessageCircle className="size-4" aria-hidden="true" />WhatsApp</a>
                  {canShare ? <button type="button" onClick={() => void navigator.share({ text: message }).catch(() => {})} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-border-strong px-4 text-sm font-semibold hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent"><Share2 className="size-4" aria-hidden="true" />{t("Partager")}</button> : null}
                </div>
              </>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
