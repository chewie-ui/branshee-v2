import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SpaceBack } from "@/components/client/space-back";
import { PatientPlan } from "@/components/exercises/patient-plan";
import { requireClient } from "@/server/client-account";
import { myExercisePlans, planByToken } from "@/server/exercises";

export const metadata: Metadata = { title: "Mes exercices" };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const user = await requireClient(`/espace-client/programme/${encodeURIComponent(token)}`);
  const r = await planByToken(token);
  // Pas à lui, terminé ou pas commencé : la page publique sait quoi dire (et mène au nouveau programme).
  if (!r || r.customer.userId !== user.id || r.plan.startsOn > r.plan.today || !(await myExercisePlans(user.id)).some((p) => p.token === token)) redirect(`/exercices/${encodeURIComponent(token)}`);
  const { plan, business } = r;
  return (
    <>
      <SpaceBack href="/espace-client/exercices">Mes exercices</SpaceBack>
      <div className="flex flex-col gap-4"><PatientPlan token={plan.token} locale="fr" pro={business.name} phone={business.phone} startsOn={plan.startsOn} endsOn={plan.endsOn} stage={plan.stage} today={plan.today} content={plan.content} logs={plan.logs} /></div>
    </>
  );
}
