import type { Metadata } from "next";
import { BankKeyForm } from "@/components/admin/bank-key-form";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requireSuperadmin } from "@/server/admin";
import { bankApp, bankRedirectUrl } from "@/server/bank/provider";

export const metadata: Metadata = { title: "Banque" };
export const dynamic = "force-dynamic";

/** Accès à Enable Banking : état de l'application, et dépôt de la clé. */
export default async function Page() {
  await requireSuperadmin();
  const app = await bankApp();
  return (
    <>
      <PageHeader title="Banque" description="L'accès Enable Banking qui permet de connecter un compte." />
      <Card className="max-w-xl space-y-4 p-5">
        <p className="flex items-center gap-2 text-sm">
          {app === null ? <Badge>Aucune clé</Badge> : app === "error" ? <Badge tone="danger">Enable Banking refuse la clé ou ne répond pas</Badge> : <><Badge tone={app.active ? "success" : "warning"}>{app.active ? "Active" : "À activer chez Enable Banking"}</Badge><span className="font-medium">{app.name}</span></>}
        </p>
        <BankKeyForm replace={app !== null} />
        <p className="text-sm break-words text-muted">Adresse de retour à déclarer : <code>{bankRedirectUrl()}</code></p>
      </Card>
    </>
  );
}
