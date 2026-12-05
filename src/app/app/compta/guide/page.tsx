import { PageHeader } from "@/components/ui/page-header";
import { ComptaGuide } from "@/components/compta/compta-guide";
import { todayIn } from "@/lib/planning";
import { appMetadata } from "@/server/app-locale";
import { assistantConfigured } from "@/server/assistant";
import { comptaAnswers } from "@/server/compta-guide";
import { requireContext } from "@/server/context";
import { getSellerSettings } from "@/server/invoicing";

export const generateMetadata = appMetadata("Guide comptable");

/** Guide comptable : quelques questions, puis tout ce qu'il faut faire (TVA, listing, Peppol…), quand et comment. */
export default async function Page() {
  const ctx = await requireContext("invoices.view", { app: "compta" });
  const [answers, seller] = await Promise.all([comptaAnswers(ctx.business.id), getSellerSettings(ctx.business.id)]);
  return (
    <>
      <PageHeader title="Guide comptable" description="Vous n'y connaissez rien ? Répondez à quelques questions : Skydev vous explique votre situation, ce que vous devez faire, quand, et ce qu'il fait pour vous." />
      <ComptaGuide initial={answers} today={todayIn(ctx.business.timezone)} canManage={ctx.can("invoices.manage")} invoiceRegime={seller.saved ? seller.vatRegime : null} ai={assistantConfigured()} />
    </>
  );
}
