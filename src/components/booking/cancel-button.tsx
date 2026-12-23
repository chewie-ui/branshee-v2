"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { cancelByToken } from "@/server/actions/manage";
import { useI18n } from "@/i18n/client";

export function CancelButton({ token }: { token: string }) {
  const { t, tr } = useI18n();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!confirming) {
    return (
      <Button variant="ghost" className="h-12 w-full rounded-full text-base hover:text-danger" onClick={() => setConfirming(true)}>
        {t("manage.cancelAppointment")}
      </Button>
    );
  }
  return (
    <div className="basis-full! space-y-3 rounded-2xl bg-danger-soft p-5">
      <p className="text-base font-medium text-danger">{t("manage.cancelConfirm")}</p>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => setConfirming(false)} disabled={pending} className="h-12 flex-1 rounded-full text-base">
          {t("manage.keep")}
        </Button>
        <Button
          variant="danger"
          loading={pending}
          className="h-12 flex-1 rounded-full text-base"
          onClick={() =>
            start(async () => {
              const res = await cancelByToken(token);
              if (!res.ok) setError(res.error ? tr(res.error) : t("common.error"));
            })
          }
        >
          {t("manage.yesCancel")}
        </Button>
      </div>
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
    </div>
  );
}
