"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { Button } from "@/components/ui/button";
import { closeOtherSessions, removeAdminIp, removeTrustedDevice, revokeAdmin } from "@/server/actions/admin-security";

export function SecurityButton({ kind, id, label, confirm }: { kind: "admin" | "ip" | "trust" | "sessions"; id: string; label: string; confirm?: string }) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = () => { setAsk(false); start(async () => {
    const r = await (kind === "admin" ? revokeAdmin(id) : kind === "ip" ? removeAdminIp(id) : kind === "trust" ? removeTrustedDevice(id) : closeOtherSessions()).catch(() => ({ ok: false as const, error: "Action impossible : réessayez." }));
    setError(r.ok ? null : r.error);
    router.refresh();
  }); };
  return (
    <>
      {error ? <span className="text-sm text-danger" role="alert">{error}</span> : null}
      <Button size="sm" variant="secondary" loading={pending} onClick={() => (confirm ? setAsk(true) : run())}>{label}</Button>
      <ConfirmDialog open={ask} title={label} confirmLabel="Confirmer" danger onCancel={() => setAsk(false)} onConfirm={run}>{confirm}</ConfirmDialog>
    </>
  );
}
