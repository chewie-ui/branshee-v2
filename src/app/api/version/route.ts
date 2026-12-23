import { readChoice, wantedVersion } from "@/lib/ui-version";
import { safeInternalPath } from "@/lib/safe-path";
import { getSessionUser } from "@/server/auth/session";
import { setUiCookie } from "@/server/ui-version";

export const dynamic = "force-dynamic";

/** Pose le cookie de la version choisie (lue en base, jamais dans l'adresse), puis revient à la page demandée. */
export async function GET(req: Request) {
  const back = safeInternalPath(new URL(req.url).searchParams.get("retour")) ?? "/app";
  const s = await getSessionUser();
  const want = s ? wantedVersion({ createdAt: s.user.createdAt, choice: readChoice(s.user.nudges), launch: process.env.SKYDEV_V2_LAUNCH, now: new Date() }) : null;
  if (want) await setUiCookie(want);
  return new Response(null, { status: 307, headers: { Location: back.startsWith("/app") ? back : "/app", "Cache-Control": "no-store" } });
}
