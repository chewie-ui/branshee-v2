"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Check, Copy, Link2, Mail, Share2, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useT } from "@/components/app-locale";
import { cancelProjectInvite, inviteToProject, projectGuests, removeProjectGuest, type GuestList } from "@/server/actions/project-guests";

/** Inviter une personne extérieure sur ce projet : par e-mail, ou avec un lien à envoyer soi-même (WhatsApp, SMS…). */
export function InviteDialog({ projectId, projectName, onClose, onChange }: { projectId: string; projectName: string; onClose: () => void; onChange: () => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [list, setList] = useState<GuestList | null>(null);
  const [email, setEmail] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [gone, setGone] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const load = useCallback(async () => { const r = await projectGuests(projectId).catch(() => null); if (r?.ok) setList({ guests: r.guests, pending: r.pending }); else if (r) setMsg({ ok: false, text: r.error }); }, [projectId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture à l'ouverture de la fenêtre
  useEffect(() => { void load(); box.current?.querySelector<HTMLElement>("input")?.focus(); }, [load]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const run = (key: string, fn: () => Promise<{ ok: true; message?: string; url?: string } | { ok: false; error: string }>, after?: (url?: string) => void) => {
    setBusy(key);
    setMsg(null);
    start(async () => {
      const r = await fn().catch(() => ({ ok: false as const, error: "Action impossible. Vérifiez votre connexion." }));
      setMsg(r.ok ? (r.message ? { ok: true, text: r.message } : null) : { ok: false, text: r.error });
      if (r.ok) after?.(r.url);
      await load();
      onChange();
    });
  };
  const copy = (url: string) => navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {});
  const canShare = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="inv-title">
      <button type="button" className="absolute inset-0 bg-black/30" aria-label={t("Fermer")} tabIndex={-1} onClick={onClose} />
      <div ref={box} className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border bg-surface p-6 shadow-xl sm:rounded-2xl">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="inv-title" className="text-lg font-semibold">{t("Inviter sur ce projet")}</h2>
            <p className="mt-1 text-sm text-muted">{t("Un proche, un client, un associé : cette personne voit les tâches et les fichiers de « {name} », rien d'autre. C'est gratuit pour vous deux.", { name: projectName })}</p>
          </div>
          <button type="button" onClick={onClose} className="-mt-1 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-muted" aria-label={t("Fermer")}><X className="size-5" aria-hidden="true" /></button>
        </div>

        <form className="mt-5" noValidate onSubmit={(e) => { e.preventDefault(); if (email.trim()) run("mail", () => inviteToProject(projectId, email), (url) => { setEmail(""); setLink(url ?? null); }); }}>
          <Field label={t("Son adresse e-mail")} htmlFor="inv-mail"><Input id="inv-mail" type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="prenom@exemple.be" /></Field>
          <Button type="submit" className="mt-3 w-full" icon={<Mail className="size-4" aria-hidden="true" />} loading={pending && busy === "mail"} disabled={!email.trim() || pending}>{t("Envoyer l'invitation")}</Button>
        </form>
        <p className="my-4 flex items-center gap-3 text-sm text-muted before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">{t("ou")}</p>
        {link ? (
          <div className="rounded-xl bg-surface-muted p-3">
            <p className="text-sm wrap-anywhere">{link}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" variant="secondary" icon={copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />} onClick={() => copy(link)}>{copied ? t("Copié") : t("Copier le lien")}</Button>
              {canShare ? <Button type="button" variant="secondary" icon={<Share2 className="size-4" aria-hidden="true" />} onClick={() => navigator.share({ text: t("Rejoins-moi sur le projet « {name} » :", { name: projectName }), url: link }).catch(() => {})}>{t("Partager")}</Button> : null}
            </div>
          </div>
        ) : (
          <Button type="button" variant="secondary" className="w-full" icon={<Link2 className="size-4" aria-hidden="true" />} loading={pending && busy === "link"} disabled={pending} onClick={() => run("link", () => inviteToProject(projectId, ""), (url) => { if (url) setLink(url); })}>{t("Créer un lien à envoyer (WhatsApp, SMS…)")}</Button>
        )}
        {msg ? <p className={msg.ok ? "mt-4 rounded-lg bg-success-soft px-3 py-2 text-sm text-success" : "mt-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}

        {list?.guests.length ? (
          <section className="mt-6">
            <h3 className="text-sm font-semibold">{t("Invités")}</h3>
            <ul className="mt-1 divide-y divide-border">
              {list.guests.map((g) => (
                <li key={g.id} className="flex min-h-12 items-center gap-3 text-sm">
                  <UserRound className="size-4 shrink-0 text-muted" aria-hidden="true" /><span className="min-w-0 flex-1 font-medium break-words">{g.name}</span>
                  {gone === g.id
                    ? <Button type="button" size="sm" variant="danger" loading={pending && busy === g.id} onClick={() => run(g.id, () => removeProjectGuest(projectId, g.id), () => setGone(null))}>{t("Confirmer le retrait")}</Button>
                    : <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setGone(g.id)}>{t("Retirer")}</Button>}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {list?.pending.length ? (
          <section className="mt-6">
            <h3 className="text-sm font-semibold">{t("Invitations en attente")}</h3>
            <ul className="mt-1 divide-y divide-border">
              {list.pending.map((i) => (
                <li key={i.id} className="flex min-h-12 items-center gap-3 text-sm">
                  <span className="min-w-0 flex-1"><span className="block wrap-anywhere">{i.email ?? t("Lien à envoyer")}</span><span className="block text-muted">{t("Valable jusqu'au {date}", { date: new Intl.DateTimeFormat("fr-BE", { day: "numeric", month: "long", timeZone: "Europe/Brussels" }).format(new Date(i.expiresAt)) })}</span></span>
                  <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(i.id, () => cancelProjectInvite(projectId, i.id), () => setLink(null))}>{t("Annuler")}</Button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
