"use client";

import { useState, useTransition } from "react";
import { FileDown, FolderDown, Lock } from "lucide-react";
import { LinkRow, PlainRow, Rows } from "@/components/settings/rows";
import { Select } from "@/components/ui/field";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { saveAutoLock } from "@/server/actions/physio";

/** Sécurité des dossiers : verrouillage après inactivité et export du journal des accès. */
export function RecordSecurity({ minutes, canManage, canExportAll = false }: { minutes: number | null; canManage: boolean; canExportAll?: boolean }) {
  const t = useT();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <Rows title={t("Sécurité des dossiers")}>
      <PlainRow icon={<Lock />} title={t("Verrouillage automatique")} value={msg ? <span role="status" className={cn(msg.ok ? "text-success" : "text-danger")}>{t(msg.text)}</span> : t("Demande le mot de passe après un moment sans activité")}>
        <Select
          aria-label={t("Verrouiller la session après")}
          className="sm:w-64"
          disabled={!canManage || pending}
          defaultValue={minutes ? String(minutes) : "none"}
          onChange={(e) => {
            const v = e.target.value === "none" ? null : Number(e.target.value);
            start(async () => { const r = await saveAutoLock(v); setMsg({ ok: r.ok, text: r.ok ? r.message : r.error }); });
          }}
        >
          <option value="none">{t("Jamais")}</option>
          {[5, 10, 15, 30, 60].map((m) => <option key={m} value={m}>{t("{n} minutes", { n: m })}{m === 15 ? ` (${t("recommandé")})` : ""}</option>)}
        </Select>
      </PlainRow>
      <LinkRow download href="/app/reglages/journal/acces" icon={<FileDown />} title={t("Journal des accès")} value={t("Qui a ouvert, modifié ou imprimé un dossier (CSV)")} />
      {canExportAll ? <LinkRow download href="/app/clients/export-dossiers" icon={<FolderDown />} title={t("Tous les dossiers")} value={t("Une copie complète de vos dossiers (JSON)")} /> : null}
    </Rows>
  );
}
