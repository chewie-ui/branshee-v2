"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Check, LayoutGrid } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { setMemberApps } from "@/server/actions/team";

type Row = { id: string; name: string; viaGrade: boolean; needsAdmin: boolean };

/**
 * Apps d'une personne : celles de son grade (cochées, grisées) + celles qu'on lui ouvre en plus, à elle seule.
 * Ouvrir une application lui donne aussi les droits pour s'en servir (hors droits d'administration, réglés dans le grade).
 */
export function MemberApps({ memberId, name, gradeName, apps, extra }: { memberId: string; name: string; gradeName: string | null; apps: Row[]; extra: string[] }) {
  const [picked, setPicked] = useState<string[]>(extra.filter((id) => apps.some((a) => a.id === id && !a.viaGrade)));
  const [saved, setSaved] = useState<string[]>(picked);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const dirty = picked.slice().sort().join() !== saved.slice().sort().join();
  const toggle = (id: string, on: boolean) => { setMsg(null); setPicked((p) => (on ? [...p, id] : p.filter((x) => x !== id))); };
  const save = () =>
    start(async () => {
      const r = await setMemberApps(memberId, picked);
      if ("error" in r) setMsg({ ok: false, text: r.error });
      else { setSaved(picked); setMsg({ ok: true, text: "Enregistré. Les changements s'appliquent à sa prochaine page." }); }
    });

  return (
    <Card className="mt-6 p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold"><LayoutGrid className="size-5 text-accent" aria-hidden="true" />Apps de {name}</h2>
      <p className="mt-1 text-sm text-muted">
        {gradeName ? <>Son grade « {gradeName} » lui ouvre les applications grisées. </> : <>Sans grade, aucune application ne lui est ouverte. </>}
        Cochez une application pour l&apos;ouvrir <strong className="font-semibold text-text">à cette personne seulement</strong>, avec les droits pour s&apos;en servir.
      </p>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {apps.map((a) => {
          const on = a.viaGrade || picked.includes(a.id);
          const locked = a.viaGrade || (a.needsAdmin && !picked.includes(a.id));
          return (
            <li key={a.id}>
              <label className={`flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2 text-sm ${locked ? "border-border bg-surface-muted text-muted" : on ? "border-accent bg-accent-soft" : "border-border hover:border-border-strong"} ${locked ? "cursor-not-allowed" : "cursor-pointer"}`}>
                <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={on} disabled={locked || pending} onChange={(e) => toggle(a.id, e.target.checked)} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-text">{a.name}</span>
                  {a.viaGrade ? <span className="block text-xs">Par son grade</span> : a.needsAdmin ? <span className="block text-xs">Demande un droit de responsable : à donner dans un grade</span> : picked.includes(a.id) ? <span className="block text-xs text-accent-soft-foreground">Ouverte pour {name}</span> : null}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button onClick={save} loading={pending} disabled={!dirty || pending} icon={<Check className="size-4" aria-hidden="true" />}>Enregistrer ses applications</Button>
        <Link href="/app/equipe/grades" className="text-sm font-medium text-accent hover:underline">Ouvrir une application à tout un grade</Link>
        {msg ? <p role="status" className={`w-full text-sm ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p> : null}
      </div>
    </Card>
  );
}
