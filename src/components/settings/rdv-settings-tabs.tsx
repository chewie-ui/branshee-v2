"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useSpacePath } from "@/lib/use-space-path";
import { cn } from "@/lib/cn";
import { useT } from "@/components/app-locale";

const TABS = [
  { href: "/app/rdv/parametres", label: "Règles de réservation" },
  { href: "/app/rdv/parametres/paiements", label: "Paiements" },
  { href: "/app/rdv/parametres/notifications", label: "Messages aux clients" },
  { href: "/app/rdv/parametres/whatsapp", label: "WhatsApp" },
  { href: "/app/rdv/parametres/integrations", label: "Google Agenda" },
];

export function RdvSettingsTabs({ allow }: { allow: string[] }) {
  const t = useT();
  const path = useSpacePath();
  // Téléphone : l'onglet ouvert est toujours visible en entier dans la rangée.
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = row.current, on = el?.querySelector<HTMLElement>("[aria-current=page]");
    if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [path]);
  return (
    <nav ref={row} aria-label={t("Réglages des rendez-vous")} className="relative flex gap-1 overflow-x-auto border-b border-border">
      {TABS.filter((x) => allow.includes(x.href)).map((x) => (
        <Link key={x.href} href={x.href} aria-current={path === x.href ? "page" : undefined} className={cn("-mb-px border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap", path === x.href ? "border-accent text-text" : "border-transparent text-muted hover:text-text")}>
          {t(x.label)}
        </Link>
      ))}
    </nav>
  );
}
