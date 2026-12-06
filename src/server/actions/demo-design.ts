"use server";

import { cookies, headers } from "next/headers";
import { eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { vibeFor } from "@/lib/prospect-pages";
import { applyDemoDesign } from "@/server/demo";
import { prospectPageBySlug } from "@/server/prospect-pages";
import { rateLimit } from "@/server/auth/rate-limit";
import { clientIp } from "@/lib/client-ip";

/** Aperçu prospect : essayer un autre design sur la page de la démo (démos uniquement). */
export async function setDemoDesign(businessId: string, key: string): Promise<{ ok: boolean }> {
  const id = z.uuid().safeParse(businessId);
  if (!id.success || !/^[a-z-]{2,20}$/.test(key)) return { ok: false };
  if (!rateLimit(`demo-design:${clientIp(await headers()) ?? "?"}`, 60, 3600_000).ok) return { ok: false };
  const [b] = await db.select({ isDemo: businesses.isDemo }).from(businesses).where(eq(businesses.id, id.data));
  if (!b?.isDemo) return { ok: false };
  const slug = (await cookies()).get("sky_apercu")?.value;
  const p = slug && /^[a-z0-9-]{3,80}$/.test(slug) ? await prospectPageBySlug(slug) : null;
  const d = vibeFor(p?.sector).designs.find((x) => x.key === key);
  if (!d) return { ok: false };
  await applyDemoDesign(id.data, d.theme);
  return { ok: true };
}
