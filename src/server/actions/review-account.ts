"use server";

import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/server/admin";
import { refreshReviewDemo, setReviewPassword } from "@/server/demo";

type Result = { ok: boolean; error?: string; message?: string };

/** Le mot de passe est choisi et saisi par le responsable : il n'est ni affiché, ni journalisé. */
export async function saveReviewPassword(password: string): Promise<Result> {
  await requireSuperadmin();
  const p = String(password ?? "");
  if (p.length < 12 || p.length > 200) return { ok: false, error: "Choisissez un mot de passe d'au moins 12 caractères." };
  await setReviewPassword(p);
  revalidatePath("/admin/demos");
  return { ok: true, message: "Le compte est prêt. Saisissez le même mot de passe dans App Store Connect." };
}

export async function resetReviewDemo(): Promise<Result> {
  await requireSuperadmin();
  const done = await refreshReviewDemo(true);
  revalidatePath("/admin/demos");
  return done ? { ok: true, message: "Le salon de démonstration est remis à neuf." } : { ok: false, error: "Choisissez d'abord un mot de passe." };
}
