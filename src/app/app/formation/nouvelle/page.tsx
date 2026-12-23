import { redirect } from "next/navigation";
import { GuideEditor } from "@/components/training/guide-editor";
import { appMetadata } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { categoriesOf, trainingManager } from "@/server/training";

export const generateMetadata = appMetadata("Nouvelle fiche · Formation");

export default async function Page() {
  const ctx = await requireContext(undefined, { app: "formation" });
  if (!trainingManager(ctx)) redirect("/app/formation");
  return <GuideEditor categories={await categoriesOf(ctx.business.id)} initial={{ id: null, title: "", category: "", summary: "", yieldQty: null, yieldUnit: "", items: [], steps: [], tips: "", videoId: null, posterId: null, videoSeconds: null, published: false }} />;
}
