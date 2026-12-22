"use client";
import type { ReactNode } from "react";

/** Ouvre le panneau « Assistance » depuis n'importe quelle page. */
export function OpenAssistance({ className, children }: { className?: string; children: ReactNode }) {
  return <button type="button" className={className} onClick={() => window.dispatchEvent(new Event("sky-assistance"))}>{children}</button>;
}
