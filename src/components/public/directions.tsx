"use client";

import { useState } from "react";
import { Check, Copy, Navigation } from "lucide-react";

/** Ouvrir l'adresse dans Google Maps, Plans (Apple) ou Waze, ou la copier. */
export function Directions({ address, labels }: { address: string; labels: { directions: string; copy: string; copied: string; apple: string } }) {
  const [done, setDone] = useState(false);
  const q = encodeURIComponent(address);
  const links = [
    { label: "Google Maps", href: `https://www.google.com/maps/dir/?api=1&destination=${q}` },
    { label: labels.apple, href: `https://maps.apple.com/?daddr=${q}` },
    { label: "Waze", href: `https://waze.com/ul?q=${q}&navigate=yes` },
  ];
  const btn = "inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium transition-colors hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent";
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label={labels.directions} role="group">
      <Navigation className="size-4 text-muted" aria-hidden="true" />
      {links.map((l) => <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" className={btn}>{l.label}</a>)}
      <button
        type="button"
        className={btn}
        onClick={async () => {
          try { await navigator.clipboard.writeText(address); setDone(true); setTimeout(() => setDone(false), 1800); } catch { /* presse-papiers indisponible */ }
        }}
      >
        {done ? <Check className="size-3.5 text-success" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
        {done ? labels.copied : labels.copy}
      </button>
    </div>
  );
}
