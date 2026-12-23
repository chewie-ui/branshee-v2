import type { Metadata } from "next";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { PrintToolbar } from "@/components/invoicing/print-toolbar";
import { appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { spaceHref } from "@/server/space-url";
import { guideOf } from "@/server/training";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { absolute: "QR code de la fiche" }, robots: { index: false } };

/** À coller au poste de travail : l'employé scanne, la fiche s'ouvre. Il faut être connecté : rien n'est public. */
export default async function PrintGuide({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext(undefined, { app: "formation" });
  const [t, g] = [await appT(), await guideOf(ctx, (await params).id)];
  if (!g?.published) notFound();
  const origin = (process.env.SKYDEV_APP_URL ?? process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "");
  const path = await spaceHref(`/app/formation/${g.id}`);
  const qr = await QRCode.toDataURL(/^https?:/.test(path) ? path : `${origin}${path}`, { margin: 1, width: 900, errorCorrectionLevel: "M" });
  return (
    <div className="min-h-dvh bg-surface-muted py-6 print:bg-white print:py-0">
      <style>{`@page { size: A5; margin: 10mm; } @media print { html, body { background: #fff; } }`}</style>
      <PrintToolbar />
      <div className="mx-auto flex w-[560px] max-w-full flex-col items-center bg-white p-10 text-center text-[#18181b] shadow-sm print:w-full print:p-0 print:shadow-none">
        <p className="text-base text-[#52525b]">{ctx.business.name}</p>
        <p className="mt-2 text-4xl font-bold break-words">{g.title}</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt={t("QR code de la fiche")} className="my-6 w-full max-w-80" />
        <p className="text-xl font-semibold">{t("Scannez pour voir la vidéo et les quantités")}</p>
        <p className="mt-1 text-base text-[#52525b]">{t("Réservé à l'équipe")}</p>
      </div>
    </div>
  );
}
