import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Mail, MessageCircle } from "lucide-react";
import { HelpCenter } from "@/components/help/help-center";
import { ProSupportChat } from "@/components/support/pro-support-chat";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requireContext } from "@/server/context";
import { richTextToPlain, sanitizeArticleHtml } from "@/server/rich-text";
import { DEFAULT_HELP, DEFAULT_HELP_SKYDEV, getSupportThread, listHelpSections } from "@/server/support";
import { currentBrand } from "@/server/brand";
import { appMetadata } from "@/server/app-locale";
import { appT } from "@/server/app-locale";

export const generateMetadata = appMetadata("Aide et support");

export default async function HelpPage() {
  // Skydev : plus de page d'aide, tout se passe dans le bouton « Assistance » (en bas à droite).
  if ((await currentBrand()).id === "skydev") redirect("/app?assistance=1");
  const t = await appT();
  const ctx = await requireContext();
  const [rows, thread] = await Promise.all([listHelpSections(), getSupportThread(ctx.user.id)]);
  const sky = (await currentBrand()).id === "skydev";
  const source = rows.length ? rows : (sky ? DEFAULT_HELP_SKYDEV : DEFAULT_HELP).map((s, i) => ({ ...s, id: `default-${i}` }));
  // Les réponses sont rédigées dans l'éditeur du super-admin : HTML nettoyé avant affichage.
  const sections = source.map((s) => ({
    id: s.id,
    title: s.title,
    videos: s.videos,
    faqs: s.faqs.map((f) => ({ id: f.id, question: f.question, answerHtml: sanitizeArticleHtml(f.answer), answerText: richTextToPlain(f.answer) })),
  }));
  const supportEmail = process.env.SUPPORT_EMAIL || "support@branshee.com";
  const whatsapp = (process.env.SUPPORT_WHATSAPP || "32477443988").replace(/\D/g, "");

  return (
    <>
      <PageHeader title={t("Aide et support")} description={t("Visites guidées, vidéos, questions fréquentes, et une équipe humaine pour vous répondre.")} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <HelpCenter sections={sections} toursTitle={sky ? t("Visites guidées de l'application Rendez-vous") : undefined} showTours={!sky || ctx.canApp("rdv")} />
        <div id="contact" className="scroll-mt-6 space-y-6 lg:sticky lg:top-6 lg:self-start">
          <Card className="flex h-[560px] max-h-[80dvh] flex-col overflow-hidden">
            <CardHeader title={t("Discuter avec l'équipe")} description={t("Chat en direct avec un humain, en général en quelques minutes en journée.")} />
            <ProSupportChat initial={thread} />
          </Card>
          <Card className="divide-y divide-border">
            <a href={`mailto:${supportEmail}`} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-surface-muted">
              <Mail className="size-4 text-muted" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block font-medium">{t("Email")}</span>
                <span className="block truncate text-muted">{supportEmail}</span>
              </span>
            </a>
            {whatsapp ? (
              <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-surface-muted">
                <MessageCircle className="size-4 text-muted" aria-hidden="true" />
                <span>
                  <span className="block font-medium">WhatsApp</span>
                  <span className="block text-muted">{t("Pour une question rapide")}</span>
                </span>
              </a>
            ) : null}
          </Card>
        </div>
      </div>
    </>
  );
}
