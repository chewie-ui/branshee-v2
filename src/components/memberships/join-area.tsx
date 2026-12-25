"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { ArrowRight, Check, Clock, Search } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { useT } from "@/components/app-locale";
import { InvitationButtons } from "@/components/memberships/membership-actions";
import { switchBusiness } from "@/server/actions/business";
import { cancelJoinRequest, joinStatus, requestJoin, searchBusinesses } from "@/server/actions/memberships";
import { followRequests, type JoinRow } from "@/lib/join-requests";

type Found = Awaited<ReturnType<typeof searchBusinesses>>[number];
const EVERY = 4000;

/**
 * Rejoindre une entreprise : recherche, et suivi en direct des demandes. Dès que le responsable accepte,
 * « En attente » devient « Ouvrir », sans recharger la page.
 */
export function JoinArea({ initial, search, title, description }: { initial: JoinRow[]; search: boolean; title: string; description: string }) {
  const t = useT();
  const [rows, setRows] = useState(initial);
  // Demandes à afficher : celles en attente, et celles dont la réponse est arrivée pendant que la page est ouverte.
  const [followed, setFollowed] = useState(() => initial.filter((r) => r.status === "requested"));
  const apply = useCallback((next: JoinRow[]) => { setRows(next); setFollowed((f) => followRequests(f, next)); }, []);
  const waiting = followed.some((r) => r.status === "requested");
  useEffect(() => {
    if (!waiting) return;
    let on = true, busy = false;
    const check = async () => {
      if (busy || document.hidden) return;
      busy = true;
      const next = await joinStatus().catch(() => null);
      busy = false;
      if (on && next) apply(next);
    };
    const timer = window.setInterval(check, EVERY);
    document.addEventListener("visibilitychange", check);
    return () => { on = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, [waiting, apply]);

  const [q, setQ] = useState("");
  const [results, setResults] = useState<Found[] | null>(null);
  const [searching, startSearch] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [, start] = useTransition();
  const act = (id: string, fn: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setBusy(id);
    setErrors((e) => ({ ...e, [id]: "" }));
    start(async () => {
      const r = await fn().catch(() => ({ ok: false as const, error: t("Une erreur est survenue. Réessayez dans un instant.") }));
      if (!r.ok) setErrors((e) => ({ ...e, [id]: r.error }));
      const next = await joinStatus().catch(() => null);
      if (next) apply(next);
      setBusy(null);
    });
  };
  const cancel = (r: JoinRow) => {
    setFollowed((f) => f.filter((x) => x.businessId !== r.businessId));
    act(r.businessId, () => cancelJoinRequest(r.memberId));
  };

  const line = (b: { businessId: string; name: string; photoUrl: string | null; businessType: string | null; city: string | null }, status: string | null, row?: JoinRow, followedRow = false) => {
    const error = errors[b.businessId];
    const note = status === "requested" ? (followedRow ? t("Le responsable doit accepter. Cette page s'actualise automatiquement.") : null) : status === "refused" ? t("Le responsable a refusé la demande.") : status === "active" && followedRow ? t("Demande acceptée : vous faites partie de l'équipe.") : null;
    return (
      <li key={b.businessId} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
        <Avatar name={b.name} src={b.photoUrl} size="lg" />
        <div className="min-w-0 flex-[1_1_11rem]">
          <p className="text-base font-semibold break-words">{b.name}</p>
          <p className="text-sm break-words text-muted">{[b.businessType, b.city].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex items-center gap-2 max-sm:w-full">
          {status === "active" ? (
            <form action={switchBusiness.bind(null, b.businessId)} className="max-sm:w-full"><Button type="submit" className="max-sm:w-full" icon={<ArrowRight className="size-4" aria-hidden="true" />}>{t("Ouvrir")}</Button></form>
          ) : status === "invited" && row ? (
            <InvitationButtons memberId={row.memberId} />
          ) : status === "requested" ? (
            <>
              <span className="inline-flex h-10 items-center gap-2 rounded-full bg-surface-muted px-4 text-sm font-medium whitespace-nowrap"><Clock className="size-4 text-muted" aria-hidden="true" />{t("En attente")}</span>
              {followedRow && row ? <Button variant="ghost" loading={busy === b.businessId} onClick={() => cancel(row)}>{t("Annuler")}</Button> : null}
            </>
          ) : status === "refused" ? (
            <span className="text-sm font-medium text-muted">{t("Refusée")}</span>
          ) : (
            <Button variant="secondary" className="max-sm:w-full" loading={busy === b.businessId} onClick={() => act(b.businessId, () => requestJoin(b.businessId))}>{t("Demander à rejoindre")}</Button>
          )}
        </div>
        {error ? <p className="w-full text-sm text-danger" role="alert">{t(error)}</p> : note ? <p className="flex w-full items-center gap-2 text-sm text-muted">{status === "active" ? <Check className="size-4 shrink-0 text-success" aria-hidden="true" /> : null}{note}</p> : null}
      </li>
    );
  };

  return (
    <>
      <div aria-live="polite">
        {followed.length ? (
          <Card>
            <CardHeader title={followed.length > 1 ? t("Vos demandes") : t("Votre demande")} />
            <ul className="divide-y divide-border">{followed.map((r) => line(r, r.status, r, true))}</ul>
          </Card>
        ) : null}
      </div>
      {search ? (
        <Card className={followed.length ? "mt-6" : undefined}>
          <CardHeader title={title} description={description} />
          <form className="flex flex-wrap gap-2 p-5" onSubmit={(e) => { e.preventDefault(); if (q.trim().length > 1) startSearch(async () => setResults(await searchBusinesses(q))); }}>
            <div className="relative min-w-0 flex-[1_1_14rem]">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" aria-hidden="true" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Nom de l'entreprise ou ville")} className="pl-11" aria-label={t("Nom de l'entreprise ou ville")} minLength={2} />
            </div>
            <Button type="submit" variant="secondary" className="max-sm:w-full" loading={searching}>{t("Rechercher")}</Button>
          </form>
          {results ? (
            results.length === 0 ? <p className="px-5 pb-5 text-sm text-muted">{t("Aucune entreprise trouvée. Vérifiez le nom avec votre responsable.")}</p> : (
              <ul className="divide-y divide-border border-t border-border">
                {results.map((b) => { const mine = rows.find((r) => r.businessId === b.id); return line({ ...b, businessId: b.id }, mine?.status ?? null, mine); })}
              </ul>
            )
          ) : null}
        </Card>
      ) : null}
    </>
  );
}
