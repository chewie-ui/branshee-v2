import { notFound } from "next/navigation";
import { RoutineBoard } from "@/components/routines/board";
import { makeT } from "@/lib/i18n/app";
import { boardOf, boardPeople, guideChoices, todayBoard } from "@/server/routines";

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await boardOf(token);
  if (!b) notFound();
  const [{ today, rows, notes }, people, guides] = await Promise.all([todayBoard(b.id, b.tz, makeT("fr")), boardPeople(b.id), b.guides ? guideChoices(b.id) : []]);
  const open = new Set(guides.map((g) => g.id));
  return <RoutineBoard rows={rows.map((r) => ({ ...r, guideId: r.guideId && open.has(r.guideId) ? r.guideId : null }))} notes={notes} today={today} guides={guides} people={people} token={token} guideBase={`/tablette/${token}/fiches`} />;
}
