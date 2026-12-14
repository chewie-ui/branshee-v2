import "server-only";
import { assistantConfigured } from "@/server/assistant";
import { isPatientProfession } from "@/lib/terminology";
import { whisperReady } from "@/server/care-dictation";
import { clientWord } from "@/lib/terminology";
import { settingsMissing } from "@/lib/invoicing";
import type { AppContext } from "@/server/context";
import { catalog, customerOptions, getSellerSettings } from "@/server/invoicing";

/** Données communes à l'éditeur (nouveau document ou modification). */
export async function editorProps(ctx: AppContext) {
  const [seller, customers, cat] = await Promise.all([getSellerSettings(ctx.business.id), customerOptions(ctx.business.id), catalog(ctx.business.id)]);
  const { saved, ...sellerFields } = seller;
  return {
    seller: sellerFields,
    missing: saved ? settingsMissing(seller) : settingsMissing(seller).length ? settingsMissing(seller) : ["vos informations de facturation"],
    // Pour un devis : les mêmes mentions sans l'IBAN ; tant que rien n'est enregistré, le régime de TVA n'est pas connu.
    quoteMissing: saved ? settingsMissing({ legalName: seller.legalName, street: seller.street, zip: seller.zip, city: seller.city, bce: seller.bce, vatRegime: seller.vatRegime, vatNumber: seller.vatNumber }) : ["vos informations d'entreprise et votre régime de TVA"],
    regimeKnown: saved,
    customers,
    catalog: [...cat.services, ...cat.products],
    clientWord: clientWord(ctx.business.businessType),
    // « Décrivez, on remplit » : proposé si l'IA est branchée ; le micro seulement si la dictée est installée sur le serveur.
    assist: assistantConfigured() ? { voice: whisperReady(), scan: !isPatientProfession(ctx.business.businessType) } : null,
  };
}
