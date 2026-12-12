"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { saveVatSince } from "@/server/actions/compta-guide";

/** Mois de début d'activité (ou de la TVA) : les échéances ne commencent qu'à partir de là. */
export function VatSinceForm({ initial, canManage }: { initial: string | null; canManage: boolean }) {
  const router = useRouter();
  const [v, setV] = useState(initial ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(false);
  const save = () => start(async () => {
    const r = await saveVatSince(v).catch(() => ({ ok: false as const, error: "Enregistrement impossible." }));
    if (r.ok) { setSaved(true); router.refresh(); } else setErr(r.error);
  });
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div>
        <label htmlFor="vat-since" className="mb-1.5 block text-sm font-medium">Mois de début</label>
        <Input id="vat-since" type="month" className="w-48" value={v} onChange={(e) => { setErr(null); setSaved(false); setV(e.target.value); }} disabled={!canManage} />
      </div>
      {canManage ? <Button onClick={save} disabled={!v} loading={pending}>Enregistrer</Button> : <p className="text-sm text-muted">Seul un responsable peut le modifier.</p>}
      {saved ? <p className="w-full text-sm text-success" role="status">Enregistré.</p> : null}
      {err ? <p className="w-full text-sm text-danger" role="alert">{err}</p> : null}
    </div>
  );
}
