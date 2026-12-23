"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";

/** Cadre de la tablette : l'heure, deux grands onglets, l'écran qui reste allumé et la liste qui se met à jour seule. */
export function TabletShell({ business, token, tz, guides, children }: { business: string; token: string; tz: string; guides: boolean; children: ReactNode }) {
  const t = useT(), router = useRouter(), path = usePathname();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0), a = setInterval(tick, 5000);
    const b = setInterval(() => { if (!document.hidden && navigator.onLine) router.refresh(); }, 20_000);
    const back = () => { if (!document.hidden && navigator.onLine) router.refresh(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => { clearTimeout(first); clearInterval(a); clearInterval(b); document.removeEventListener("visibilitychange", back); window.removeEventListener("online", back); };
  }, [router]);
  // L'écran ne s'éteint pas tant que la page est ouverte (si la tablette le permet).
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const ask = () => { if (!document.hidden) void navigator.wakeLock?.request("screen").then((l) => { lock = l; }).catch(() => {}); };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => { document.removeEventListener("visibilitychange", ask); void lock?.release().catch(() => {}); };
  }, []);
  const base = `/tablette/${token}`, onGuides = path.startsWith(`${base}/fiches`);
  const fmt = (o: Intl.DateTimeFormatOptions) => (now ? new Intl.DateTimeFormat("fr-BE", { timeZone: tz, ...o }).format(now) : "\u00a0");
  const tab = (on: boolean) => cn("flex min-h-12 items-center rounded-full px-6 text-lg font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", on ? "bg-text text-background" : "bg-surface text-muted hover:text-text");
  return (
    <div data-look="sky" className="min-h-dvh bg-background">
      <main className="mx-auto max-w-4xl px-4 py-5 pb-16 sm:px-8 sm:py-8">
        <header className="mb-6 flex items-end justify-between gap-4">
          <div className="min-w-0"><p className="text-muted">{business}</p><p className="text-2xl font-semibold tracking-tight first-letter:uppercase sm:text-3xl">{fmt({ weekday: "long", day: "numeric", month: "long" })}</p></div>
          <p className="text-4xl font-bold tabular-nums sm:text-5xl">{fmt({ hour: "2-digit", minute: "2-digit" })}</p>
        </header>
        {guides ? <nav className="mb-6 flex gap-2" aria-label={t("Tablette")}><Link href={base} aria-current={!onGuides ? "page" : undefined} className={tab(!onGuides)}>{t("À faire")}</Link><Link href={`${base}/fiches`} aria-current={onGuides ? "page" : undefined} className={tab(onGuides)}>{t("Comment faire")}</Link></nav> : null}
        {children}
      </main>
    </div>
  );
}
