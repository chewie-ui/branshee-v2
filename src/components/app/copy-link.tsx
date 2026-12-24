"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/components/app-locale";
import { markLinkShared } from "@/server/actions/business";

/** Une adresse et son bouton « Copier ». Place étroite : l'adresse garde toute la ligne, le bouton passe dessous. */
export function CopyLink({ url, trackShare = false }: { url: string; trackShare?: boolean }) {
  const t = useT();
  // Trop long pour une ligne : on passe à la ligne après la dernière barre, jamais au milieu du nom.
  const shown = url.replace(/^https?:\/\//, "");
  const cut = shown.lastIndexOf("/") + 1;
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (trackShare) void markLinkShared();
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="@container">
      <div className="flex flex-col gap-3 rounded-2xl bg-surface-muted p-3 @sm:flex-row @sm:items-center @sm:pl-4">
      <span className="min-w-0 flex-1 px-1 text-base font-medium wrap-anywhere text-text @sm:px-0">{shown.slice(0, cut)}<wbr /><span className="inline-block max-w-full">{shown.slice(cut)}</span></span>
      <Button variant="secondary" className="w-full @sm:w-auto" onClick={copy} icon={copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}>
        {copied ? t("Copié") : t("Copier")}
      </Button>
      </div>
    </div>
  );
}
