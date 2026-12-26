"use client";

import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { deleteMyReview } from "@/server/actions/reviews";

export function DeleteReviewButton({ id }: { id: string }) {
  const [ask, setAsk] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" onClick={() => setAsk(true)} className="-mr-3 min-h-11 rounded-full px-3 text-base font-medium text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-danger focus-visible:outline-2 focus-visible:outline-accent max-sm:-ml-3">Supprimer</button>
      <ConfirmDialog open={ask} title="Supprimer votre avis ?" confirmLabel="Supprimer" danger loading={pending} onCancel={() => setAsk(false)} onConfirm={() => start(async () => { await deleteMyReview(id); setAsk(false); })}>Il disparaîtra de la page du professionnel.</ConfirmDialog>
    </>
  );
}
