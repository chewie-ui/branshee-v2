import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { and, eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { grades } from "@/db/schema";
import { GradeForm } from "@/components/team/grade-form";
import { withDefaults } from "@/lib/permissions";
import { ReservedNote } from "@/components/team/reserved-note";
import { PageHeader } from "@/components/ui/page-header";
import { requireContext } from "@/server/context";
import { currentBrand } from "@/server/brand";
import { ACCESS_PARTS, appNeedsAdmin } from "@/lib/apps";
import { gradeOpens, visibleApps } from "@/server/apps";
import { appMetadata, appT } from "@/server/app-locale";

export const generateMetadata = appMetadata("Modifier le grade");

export default async function EditGradePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext("grades.manage");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const [g] = await db.select().from(grades).where(and(eq(grades.id, id.data), eq(grades.businessId, ctx.business.id)));
  if (!g) notFound();
  const t = await appT();
  // Seulement les applications installées dans l'entreprise, allumées si le grade les voit aujourd'hui.
  const apps = (await currentBrand()).id === "skydev" ? (await visibleApps(ctx)).filter((a) => a.id !== "reglages").flatMap((a) => [{ id: a.id, name: a.name }, ...(ACCESS_PARTS[a.id] ?? []).map((p) => ({ id: p.id, name: t(p.name) }))]).map((a) => ({ id: a.id as string, name: a.name, on: gradeOpens(g.permissions, g.appAccess ?? null, a.id), needsAdmin: appNeedsAdmin(a.id) })) : undefined;
  return (
    <div>
      <Link href="/app/equipe/grades" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden="true" />
        Grades
      </Link>
      <PageHeader title={g.name} />
      {apps ? <ReservedNote businessId={ctx.business.id} apps={await visibleApps(ctx)} /> : null}
      <GradeForm id={g.id} name={g.name} permissions={withDefaults(g.permissions)} isBuiltIn={g.isBuiltIn} apps={apps} />
    </div>
  );
}
