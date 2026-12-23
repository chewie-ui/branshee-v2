"use client";

import type { ReactNode } from "react";
import { unsubscribeDevice } from "@/lib/device-push";
import { logout } from "@/server/actions/auth";

/** Se déconnecter coupe aussi les notifications de cet appareil : la personne suivante ne doit pas les recevoir. */
export function LogoutForm({ children }: { children: ReactNode }) {
  return <form action={async () => { await Promise.race([unsubscribeDevice().catch(() => null), new Promise((r) => setTimeout(r, 1500))]); await logout(); }}>{children}</form>;
}
