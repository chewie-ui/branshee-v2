"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bike, ChevronRight, QrCode, Tablet } from "lucide-react";
import { useT } from "@/components/app-locale";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { setOrderMode } from "@/server/actions/orders";

type Mode = "table" | "counter" | "online";
const MODES = [
  { id: "table", icon: QrCode, title: "À table", text: "Le client scanne le QR code de sa table et commande sur son téléphone.", href: "/app/commandes/tables", open: "Tables et QR codes", off: "Désactiver la commande à table ?", offText: "Les QR codes de vos tables cesseront de fonctionner. Vos tables sont conservées." },
  { id: "counter", icon: Tablet, title: "Au comptoir", text: "Le client commande sur une tablette, reçoit un numéro et paie au comptoir.", href: "/app/commandes/borne", open: "Ouvrir la page Borne", off: "Désactiver la borne ?", offText: "La tablette et l'écran des numéros cesseront de fonctionner avec le lien actuel." },
  { id: "online", icon: Bike, title: "En ligne", text: "Le client commande sur votre page, à livrer ou à emporter. Sans commission.", href: "/app/livraison/reglages", open: "Zones et réglages", off: "Désactiver la commande en ligne ?", offText: "Vos clients ne pourront plus commander en ligne. Vos zones et vos heures sont conservées." },
] as const;

/** Trois façons de commander : le responsable active seulement celles qu'il utilise, le menu suit. */
export function ModePicker({ modes, allowed }: { modes: Record<Mode, boolean>; allowed: Record<Mode, boolean> }) {
  const t = useT();
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<Mode | null>(null);
  const [closing, setClosing] = useState<Mode | null>(null);
  const [pending, start] = useTransition();
  const set = (mode: Mode, on: boolean) => {
    setBusy(mode);
    start(async () => {
      const r = await setOrderMode(mode, on).catch(() => ({ ok: false as const, error: "Action impossible. Vérifiez votre connexion." }));
      setClosing(null);
      if (r.ok && "goto" in r && r.goto) return router.push(r.goto);
      setMsg(r.ok ? (r.message ? { ok: true, text: r.message } : null) : { ok: false, text: r.error });
      router.refresh();
    });
  };
  const closed = MODES.find((m) => m.id === closing);
  return (
    <div className="space-y-4">
      {msg ? <p className={cn("rounded-2xl px-5 py-4 text-base", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}
      <ul className="grid gap-4 lg:grid-cols-3">
        {MODES.filter((m) => allowed[m.id]).map((m) => {
          const on = modes[m.id];
          return (
            <li key={m.id}>
              <Card className="flex h-full flex-col p-6">
                <div className="flex items-center justify-between gap-3">
                  <span className={cn("flex size-14 items-center justify-center rounded-[18px] transition-colors duration-200", on ? "bg-accent text-accent-foreground" : "bg-surface-muted text-muted")} aria-hidden="true"><m.icon className="size-7" strokeWidth={1.75} /></span>
                  {on ? <span className="rounded-full bg-success-soft px-3 py-1 text-base font-medium text-success">{t("Activé")}</span> : null}
                </div>
                <h2 className="mt-5 text-xl font-bold tracking-tight">{t(m.title)}</h2>
                <p className="mt-1 mb-6 text-base text-muted">{t(m.text)}</p>
                <div className="mt-auto space-y-2">
                  {on ? (
                    <>
                      <Link href={m.href} className="flex min-h-12 items-center justify-between gap-2 rounded-full bg-surface-muted px-5 text-base font-semibold transition-colors duration-150 hover:bg-accent-soft hover:text-accent-soft-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">{t(m.open)}<ChevronRight className="size-5" aria-hidden="true" /></Link>
                      <Button variant="ghost" className="h-12 w-full rounded-full text-base" disabled={pending} onClick={() => setClosing(m.id)}>{t("Désactiver")}</Button>
                    </>
                  ) : (
                    <Button className="h-12 w-full rounded-full text-base" loading={pending && busy === m.id} disabled={pending} onClick={() => set(m.id, true)}>{t("Activer")}</Button>
                  )}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      <ConfirmDialog open={!!closed} title={closed ? t(closed.off) : ""} confirmLabel={t("Désactiver")} danger loading={pending} onCancel={() => setClosing(null)} onConfirm={() => set(closing!, false)}>{closed ? t(closed.offText) : ""}</ConfirmDialog>
    </div>
  );
}
