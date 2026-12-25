"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { acceptInvitation, decideJoinRequest, declineInvitation, deleteBusinessByOwner, leaveBusiness, setBusinessPausedByOwner } from "@/server/actions/memberships";
import { useT } from "@/components/app-locale";

type R = { ok: true; message?: string } | { ok: false; error: string };

function useRun() {
  const t = useT();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = (fn: () => Promise<R>) => start(async () => { const r = await fn(); setMsg(r.ok ? { ok: true, text: r.message ?? t("Fait.") } : { ok: false, text: r.error }); });
  const node = msg ? <p className={cn("text-sm", msg.ok ? "text-success" : "text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null;
  return { pending, run, node };
}

export function InvitationButtons({ memberId }: { memberId: string }) {
  const { pending, run, node } = useRun();
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        loading={pending}
        onClick={() =>
          run(async () => {
            const r = await acceptInvitation(memberId);
            // Invitation acceptée : on entre directement dans l'établissement.
            if (r.ok) router.push("/app");
            return r;
          })
        }
      >
        Accepter
      </Button>
      <Button size="sm" variant="ghost" loading={pending} onClick={() => run(() => declineInvitation(memberId))}>Refuser</Button>
      {node}
    </div>
  );
}

export function JoinRequestButtons({ memberId }: { memberId: string }) {
  const { pending, run, node } = useRun();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" loading={pending} onClick={() => run(() => decideJoinRequest(memberId, true))}>Accepter</Button>
      <Button size="sm" variant="ghost" loading={pending} onClick={() => run(() => decideJoinRequest(memberId, false))}>Refuser</Button>
      {node}
    </div>
  );
}

export function OwnerControls({ businessId, name, paused }: { businessId: string; name: string; paused: boolean }) {
  const t = useT();
  const { pending, run, node } = useRun();
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" loading={pending} onClick={() => run(() => setBusinessPausedByOwner(businessId, !paused))}>{paused ? t("Réactiver la réservation en ligne") : t("Mettre en pause")}</Button>
        {confirm === null ? <Button size="sm" variant="ghost" onClick={() => setConfirm("")}>{t("Supprimer…")}</Button> : null}
      </div>
      {confirm !== null ? (
        <form className="space-y-2 rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm" onSubmit={(e) => { e.preventDefault(); run(() => deleteBusinessByOwner(businessId, confirm)); }}>
          <p className="text-danger">Suppression définitive de « {name} » : la page de réservation disparaît et l&apos;équipe perd l&apos;accès. Saisissez le nom pour confirmer.</p>
          <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label={t("Nom de l'établissement")} />
          <div className="flex gap-2">
            <Button type="submit" size="sm" variant="danger" loading={pending} disabled={confirm.trim().toLowerCase() !== name.trim().toLowerCase()}>{t("Supprimer définitivement")}</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setConfirm(null)}>{t("Annuler")}</Button>
          </div>
        </form>
      ) : null}
      {node}
    </div>
  );
}

export function LeaveButton({ businessId }: { businessId: string }) {
  const t = useT();
  const { pending, run, node } = useRun();
  const [sure, setSure] = useState(false);
  return (
    <div className="flex items-center gap-2">
      {sure ? <Button size="sm" variant="danger" loading={pending} onClick={() => run(() => leaveBusiness(businessId))}>{t("Confirmer")}</Button> : <Button size="sm" variant="ghost" onClick={() => setSure(true)}>Quitter</Button>}
      {node}
    </div>
  );
}
