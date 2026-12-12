"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { saveTaxInputs } from "@/server/actions/compta-guide";

const input = "h-11 w-full rounded-lg border border-border-strong bg-surface px-3 text-[15px] tabular-nums focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-60";

/** Les trois chiffres que Skydev ne peut pas connaître, enregistrés une fois pour l'estimation de l'impôt. */
export function TaxInputsForm({ initial, canManage, showVehicle }: { initial: { vehicle: string; other: string; communal: string }; canManage: boolean; showVehicle: boolean }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => { setErr(null); setSaved(false); setV((x) => ({ ...x, [k]: e.target.value })); };
  return (
    <form
      className="grid gap-3 px-5 py-4 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveTaxInputs(v);
          if (r.ok) { setSaved(true); router.refresh(); } else setErr(r.error);
        });
      }}
    >
      <label className="block"><span className="mb-1.5 block text-sm font-medium">Vos autres revenus imposables par an (€)</span><input inputMode="decimal" value={v.other} onChange={set("other")} disabled={!canManage} placeholder="salaire imposable, 0 sinon" className={input} /></label>
      <label className="block"><span className="mb-1.5 block text-sm font-medium">Taxe communale (%)</span><input inputMode="decimal" value={v.communal} onChange={set("communal")} disabled={!canManage} placeholder="7" className={input} /></label>
      {showVehicle ? <label className="block"><span className="mb-1.5 block text-sm font-medium">Part déductible de la voiture (%)</span><input inputMode="numeric" value={v.vehicle} onChange={set("vehicle")} disabled={!canManage} placeholder="ex. 50" className={input} /></label> : null}
      {canManage ? <div className="flex flex-wrap items-center gap-3 sm:col-span-3"><Button type="submit" loading={pending}>Enregistrer</Button>{saved ? <span className="text-sm text-success" role="status">Enregistré.</span> : null}{err ? <span className="text-sm text-danger" role="alert">{err}</span> : null}</div> : null}
    </form>
  );
}
