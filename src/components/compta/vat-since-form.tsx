"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { saveVatSince } from "@/server/actions/compta-guide";

/** « Depuis quand facturez-vous la TVA ? » : un mois, et les déclarations ne commencent qu'à partir de là. */
export function VatSinceForm({ initial, canManage }: { initial: string | null; canManage: boolean }) {
  const router = useRouter();
  const [v, setV] = useState(initial ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    const r = await saveVatSince(v).catch(() => ({ ok: false as const, error: "Enregistrement impossible." }));
    if (r.ok) router.refresh(); else setErr(r.error);
  });
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div>
        <label htmlFor="vat-since" className="mb-1.5 block text-sm font-medium">Mois de début</label>
        <Input id="vat-since" type="month" className="w-48" value={v} onChange={(e) => { setErr(null); setV(e.target.value); }} disabled={!canManage} />
      </div>
      {canManage ? <Button onClick={save} disabled={!v} loading={pending}>Enregistrer</Button> : <p className="text-sm text-muted">Seul un responsable peut le modifier.</p>}
      {err ? <p className="w-full text-sm text-danger" role="alert">{err}</p> : null}
    </div>
  );
}
