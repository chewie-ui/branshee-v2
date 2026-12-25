"use client";

import "./globals.css";
import { PageError } from "@/components/app/page-error";

/** Dernier recours : le cadre du site lui-même a planté. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return <html lang="fr"><body className="min-h-dvh antialiased"><PageError error={error} /></body></html>;
}
