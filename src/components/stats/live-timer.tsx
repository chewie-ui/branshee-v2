"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useT } from "@/components/app-locale";

/** Le chrono en cours sur cet appareil, seconde par seconde. Rien quand aucun chrono ne tourne. */
export function LiveTimer({ names }: { names: Record<string, string> }) {
  const t = useT();
  const [run, setRun] = useState<{ projectId: string; s: number } | null>(null);
  useEffect(() => {
    const read = () => {
      try {
        const v = JSON.parse(localStorage.getItem("sky-timer") ?? "null") as { projectId: string; start: number } | null;
        setRun(v && names[v.projectId] ? { projectId: v.projectId, s: Math.max(0, Math.floor((Date.now() - v.start) / 1000)) } : null);
      } catch { setRun(null); }
    };
    read();
    const id = setInterval(read, 1000);
    return () => clearInterval(id);
  }, [names]);
  if (!run) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    <Link href={`/app/projets/${run.projectId}`} className="group flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-accent/40 bg-surface p-5 transition-colors duration-150 hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
      <span className="relative flex size-3 shrink-0" aria-hidden="true"><span className="absolute inset-0 rounded-full bg-accent opacity-60 motion-safe:animate-ping" /><span className="relative size-3 rounded-full bg-accent" /></span>
      <span className="min-w-0 flex-1"><span className="block text-base text-muted">{t("Chrono en cours")}</span><span className="block text-lg font-semibold break-words">{names[run.projectId]}</span></span>
      <span className="text-3xl font-bold tracking-tight tabular-nums" role="timer">{Math.floor(run.s / 3600)}:{p(Math.floor((run.s % 3600) / 60))}:{p(run.s % 60)}</span>
      <ArrowRight className="size-5 text-accent transition-transform duration-150 group-hover:translate-x-1 motion-reduce:transform-none" aria-hidden="true" />
    </Link>
  );
}
