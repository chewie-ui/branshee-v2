"use client";

import { useState, useTransition } from "react";
import { Copy, ExternalLink, Tablet } from "lucide-react";
import { useT } from "@/components/app-locale";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { setBoard } from "@/server/actions/routines";

/** Relier une tablette : scanner le QR code avec elle, et c'est tout. */
export function TabletSetup({ url, qr }: { url: string | null; qr: string | null }) {
  const t = useT();
  const [msg, setMsg] = useState<string | null>(null);
  const [sure, setSure] = useState<"regenerate" | "off" | null>(null);
  const [pending, start] = useTransition();
  const act = (m: "on" | "regenerate" | "off") => start(async () => { const r = await setBoard(m).catch(() => ({ ok: false as const, error: "Pas de connexion. Réessayez." })); setSure(null); setMsg(r.ok ? (m === "regenerate" ? t("Nouveau lien prêt. L'ancien ne fonctionne plus.") : null) : t(r.error)); });
  if (!url)
    return (
      <Card className="flex flex-col items-center px-6 py-12 text-center">
        <Tablet className="size-12 text-accent" strokeWidth={1.5} aria-hidden="true" />
        <h2 className="mt-4 text-xl font-semibold">{t("Une tablette pour toute l'équipe")}</h2>
        <p className="mt-2 max-w-md text-muted">{t("Posée au mur ou au comptoir, elle montre ce qu'il y a à faire. Chacun touche la ligne, puis son nom. Pas besoin de se connecter.")}</p>
        <Button className="mt-6 h-12 px-6 text-base" loading={pending} onClick={() => act("on")}>{t("Relier une tablette")}</Button>
        {msg ? <p role="alert" className="mt-3 text-danger">{msg}</p> : null}
      </Card>
    );
  return (
    <Card className="flex flex-wrap items-center gap-8 p-6 sm:p-8">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {qr ? <img src={qr} alt={t("QR code de la tablette")} className="size-56 rounded-2xl bg-white p-2 max-sm:mx-auto" /> : null}
      <div className="min-w-0 flex-[1_1_18rem] space-y-5">
        <ol className="space-y-2 text-lg"><li>{t("1. Scannez ce code avec la tablette.")}</li><li>{t("2. Ajoutez la page à son écran d'accueil.")}</li><li>{t("3. Laissez-la ouverte : elle s'actualise automatiquement.")}</li></ol>
        <div className="flex flex-wrap gap-2">
          <a href={url} target="_blank" rel="noopener" className="inline-flex h-11 items-center gap-2 rounded-lg border border-border-strong px-4 text-sm font-medium transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent"><ExternalLink className="size-4" aria-hidden="true" />{t("Ouvrir ici")}</a>
          <Button variant="secondary" className="h-11" icon={<Copy className="size-4" aria-hidden="true" />} onClick={() => navigator.clipboard.writeText(url).then(() => setMsg(t("Lien copié.")), () => setMsg(url))}>{t("Copier le lien")}</Button>
        </div>
        <p className="text-sm text-muted">{t("Toute personne qui a ce lien peut voir la liste et les fiches de formation. Tablette perdue ? Changez le lien.")}</p>
        <div className="flex flex-wrap gap-2">
          {(["regenerate", "off"] as const).map((m) => <Button key={m} variant={sure === m ? "danger" : "ghost"} className="h-11" loading={pending && sure === m} onClick={() => (sure === m ? act(m) : setSure(m))}>{sure === m ? t("Oui, l'ancien lien s'arrête") : m === "off" ? t("Couper la tablette") : t("Changer le lien")}</Button>)}
        </div>
        {msg ? <p role="status" className="text-sm break-all text-muted">{msg}</p> : null}
      </div>
    </Card>
  );
}
