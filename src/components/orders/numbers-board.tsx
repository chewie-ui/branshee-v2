"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { FullscreenButton } from "@/components/timeclock/kiosk-setup";
import { Brand } from "@/components/brand";
import { cn } from "@/lib/cn";

/** Numéros en préparation et prêts, lisibles de loin. S'actualise toutes les cinq secondes. */
export function NumbersBoard({ name, preparing, ready }: { name: string; preparing: number[]; ready: number[] }) {
  const router = useRouter();
  useEffect(() => { const id = setInterval(() => router.refresh(), 5000); return () => clearInterval(id); }, [router]);
  const column = (title: string, list: number[], done: boolean) => (
    <section className={cn("rounded-[28px] p-6 sm:p-10", done ? "bg-success-soft text-success" : "bg-surface")} aria-live="polite">
      <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
      {list.length ? <ul className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-4">{list.map((n) => <li key={n} className={cn("text-6xl leading-tight font-bold tabular-nums sm:text-8xl", !done && "text-muted")}>{n}</li>)}</ul> : <p className="mt-8 text-2xl opacity-70">Aucune commande</p>}
    </section>
  );
  return (
    <div data-look="sky" data-shop className="flex min-h-dvh flex-col bg-background p-5 select-none sm:p-8">
      <header className="mb-6 flex items-center justify-between gap-4"><p className="text-2xl font-semibold tracking-tight break-words">{name}</p><span className="flex items-center gap-4"><FullscreenButton /><Brand brand="skydev" /></span></header>
      <main className="grid flex-1 gap-5 md:grid-cols-2">{column("En préparation", preparing, false)}{column("Prête", ready, true)}</main>
    </div>
  );
}
