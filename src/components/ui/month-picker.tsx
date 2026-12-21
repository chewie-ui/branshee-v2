"use client";

import { useT } from "@/components/app-locale";
import { Select } from "@/components/ui/field";
import { cn } from "@/lib/cn";

/**
 * Choix d'un mois, en deux menus.
 *
 * `<input type="month">` n'existe pas sur Safari : le navigateur le rend comme un champ texte
 * ordinaire, sans calendrier et sans contrôle — on peut y écrire n'importe quoi, et le formulaire
 * repart avec une valeur fausse. Deux menus donnent le même résultat partout, et il n'y a plus
 * de format à deviner.
 *
 * Valeur échangée : « AAAA-MM », ou une chaîne vide tant que le mois n'est pas complet.
 */
export function MonthPicker({
  id,
  value,
  onChange,
  disabled,
  from,
  to,
  className,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Première année proposée. Par défaut, dix ans en arrière. */
  from?: number;
  /** Dernière année proposée. Par défaut, l'année prochaine. */
  to?: number;
  className?: string;
}) {
  const t = useT();
  const now = new Date().getFullYear();
  const first = from ?? now - 10;
  const last = to ?? now + 1;
  const [y, m] = /^\d{4}-\d{2}$/.test(value) ? value.split("-") : ["", ""];
  const years = Array.from({ length: Math.max(1, last - first + 1) }, (_, i) => String(last - i));
  const months = [
    t("janvier"), t("février"), t("mars"), t("avril"), t("mai"), t("juin"),
    t("juillet"), t("août"), t("septembre"), t("octobre"), t("novembre"), t("décembre"),
  ];
  // Un mois sans année ne veut rien dire : on ne remonte la valeur que lorsque les deux sont là.
  const emit = (year: string, month: string) => onChange(year && month ? `${year}-${month}` : "");
  return (
    <div className={cn("flex gap-2", className)}>
      <Select id={id} aria-label={t("Mois")} value={m} disabled={disabled} onChange={(e) => emit(y, e.target.value)} className="min-w-0 flex-1">
        <option value="">{t("Mois")}</option>
        {months.map((name, i) => <option key={name} value={String(i + 1).padStart(2, "0")}>{name}</option>)}
      </Select>
      <Select aria-label={t("Année")} value={y} disabled={disabled} onChange={(e) => emit(e.target.value, m)} className="w-28 shrink-0">
        <option value="">{t("Année")}</option>
        {years.map((year) => <option key={year}>{year}</option>)}
      </Select>
    </div>
  );
}
