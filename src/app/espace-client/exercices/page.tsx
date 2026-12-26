import type { Metadata } from "next";
import { Check, Dumbbell } from "lucide-react";
import { EmptyCard, IconLead, LinkRow } from "@/components/client/client-ui";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requireClient } from "@/server/client-account";
import { myExercisePlans } from "@/server/exercises";

export const metadata: Metadata = { title: "Mes exercices" };

export default async function MyExercises() {
  const user = await requireClient("/espace-client/exercices");
  const plans = await myExercisePlans(user.id);
  return (
    <>
      <PageHeader title="Exercices" />
      {plans.length ? <Card><ul className="divide-y divide-border">{plans.map((p) => <LinkRow key={p.token} href={`/espace-client/programme/${p.token}`} lead={<IconLead icon={p.doneToday ? Check : Dumbbell} tone={p.doneToday ? "success" : undefined} />} title={p.title} sub={`${p.business}. ${p.doneToday ? "Fait aujourd'hui" : "À faire aujourd'hui"}`} />)}</ul></Card>
        : <EmptyCard icon={Dumbbell} title="Aucun programme en cours" text="Quand votre kinésithérapeute ou votre coach vous donne des exercices, ils apparaissent ici." />}
    </>
  );
}
