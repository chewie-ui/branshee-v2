"use server";

import { createPrivateKey } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/server/admin";
import { BankError, saveBankKey } from "@/server/bank/provider";

/** Dépôt de la clé Enable Banking (fichier .pem dont le nom est l'identifiant de l'application). */
export async function uploadBankKey(fd: FormData): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  await requireSuperadmin();
  const f = fd.get("file");
  if (!(f instanceof File) || !f.size || f.size > 20_000) return { ok: false, error: "Choisissez le fichier .pem téléchargé chez Enable Banking." };
  const appId = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i.exec(String(fd.get("appId") || "") || f.name)?.[0]?.toLowerCase();
  if (!appId) return { ok: false, error: "Le nom du fichier ne contient pas l'identifiant de l'application : ne le renommez pas." };
  const key = await f.text();
  try {
    if (createPrivateKey(key).asymmetricKeyType !== "rsa") throw new Error();
  } catch {
    return { ok: false, error: "Ce fichier n'est pas une clé privée valide." };
  }
  try {
    const app = await saveBankKey({ appId, key });
    revalidatePath("/admin/banque");
    revalidatePath("/app/banque");
    return { ok: true, message: app.active ? "Clé enregistrée. Vous pouvez connecter vos comptes dans Comptabilité › Banque." : "Clé enregistrée. Il reste à activer l'application chez Enable Banking." };
  } catch (e) {
    if (e instanceof BankError && (e.status === 401 || e.status === 403)) return { ok: false, error: "Enable Banking ne reconnaît pas cette clé. Vérifiez que l'application existe toujours." };
    console.error("[banque] dépôt de la clé :", e instanceof BankError ? e.message : "erreur");
    return { ok: false, error: "Enable Banking ne répond pas pour le moment. Rien n'a été enregistré : réessayez." };
  }
}
