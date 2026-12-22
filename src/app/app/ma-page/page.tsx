import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MyPageCard } from "@/components/apps/my-page-card";
import { PageScoreCard } from "@/components/directory/page-score-card";
import { PageHeader } from "@/components/ui/page-header";
import { matchMetier, metierVilleUrl, pageCompleteness } from "@/lib/directory";
import { slugify } from "@/lib/slug";
import { requireContext } from "@/server/context";
import { pageFacts } from "@/server/directory";
import { publicState } from "@/server/live";
import { onlineItems } from "@/server/online";

export const metadata: Metadata = { title: "Ma page en ligne" };

/** L'adresse publique, ce qui est allumé ou coupé, et ce qu'il manque pour être trouvé. */
export default async function MyPage() {
  const ctx = await requireContext("settings.manage");
  const live = await publicState(ctx.business.id);
  if (!live.path) redirect("/app");
  const locale = ctx.user.locale ?? "fr";
  const facts = live.page ? await pageFacts(ctx.business.id) : null;
  const score = facts ? pageCompleteness(facts) : null;
  const m = facts?.btype ? matchMetier(facts.btype) : null;
  const metier = m?.slug ?? slugify(facts?.btype ?? ""), ville = slugify(facts?.city ?? "");
  const found = !!metier && !!ville;
  return (
    <>
      <PageHeader title="Ma page en ligne" />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <MyPageCard url={`${(process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "")}${live.path}`} items={await onlineItems(ctx)} locale={locale} />
        {score ? <PageScoreCard items={score.items} percent={score.percent} searchHref={found ? metierVilleUrl(metier, ville) : null} searchLabel={found ? `${(m?.nom ?? facts?.btype ?? "").toLowerCase()} à ${facts?.city?.trim()}` : null} locale={locale} /> : null}
      </div>
    </>
  );
}
