"use client";

import { useState } from "react";
import { Field, Input, Select } from "@/components/ui/field";
import { saveBookingRules } from "@/server/actions/settings";
import { Section, SettingsForm, Toggle } from "./settings-form";
import { useT } from "@/components/app-locale";

type R = {
  slotMode: "fixed" | "interval";
  slotIntervalMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  minLeadMin: number | null;
  cancelCutoffHours: number | null;
  horizonDays: number | null;
  autoConfirm: boolean;
  phoneRequired: boolean;
  firstVisitQuestion: { enabled: boolean; question: string; newLabel: string; existingLabel: string };
  allowOverbooking: boolean;
  waitlistEnabled: boolean;
  smartGrouping: { enabled: boolean; windowHours: number; weekdays: number[] };
};
const WEEKDAYS = [[1, "Lun"], [2, "Mar"], [3, "Mer"], [4, "Jeu"], [5, "Ven"], [6, "Sam"], [0, "Dim"]] as const;

const LEADS = [
  { v: "none", l: "Aucun" },
  { v: "30", l: "30 minutes" },
  { v: "60", l: "1 heure" },
  { v: "120", l: "2 heures" },
  { v: "240", l: "4 heures" },
  { v: "720", l: "12 heures" },
  { v: "1440", l: "24 heures" },
  { v: "2880", l: "48 heures" },
];
const HORIZONS = [
  { v: "none", l: "Sans limite" },
  { v: "7", l: "1 semaine" },
  { v: "14", l: "2 semaines" },
  { v: "30", l: "1 mois" },
  { v: "60", l: "2 mois" },
  { v: "90", l: "3 mois" },
  { v: "180", l: "6 mois" },
  { v: "365", l: "1 an" },
];
const CUTOFFS = [
  { v: "none", l: "Jusqu'au dernier moment" },
  { v: "1", l: "Jusqu'à 1 heure avant" },
  { v: "2", l: "Jusqu'à 2 heures avant" },
  { v: "6", l: "Jusqu'à 6 heures avant" },
  { v: "12", l: "Jusqu'à 12 heures avant" },
  { v: "24", l: "Jusqu'à 24 heures avant" },
  { v: "48", l: "Jusqu'à 48 heures avant" },
  { v: "72", l: "Jusqu'à 72 heures avant" },
];
const BUFFERS = [0, 5, 10, 15, 20, 30, 45, 60];

export function RulesForm({ r, showBuffers = true }: { r: R; showBuffers?: boolean }) {
  const t = useT();
  const [mode, setMode] = useState(r.slotMode);
  const [fv, setFv] = useState(r.firstVisitQuestion.enabled);
  const pick = (list: { v: string }[], value: number | null) => (value == null ? "none" : list.some((x) => x.v === String(value)) ? String(value) : "custom");
  const [lead, setLead] = useState(pick(LEADS, r.minLeadMin));
  const [horizon, setHorizon] = useState(pick(HORIZONS, r.horizonDays));
  const [sg, setSg] = useState(r.smartGrouping.enabled);
  const [sgDays, setSgDays] = useState<number[]>(r.smartGrouping.weekdays);

  return (
    <SettingsForm action={saveBookingRules}>
      {(err) => (
        <>
          <Section title={t("Créneaux proposés")}>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">{t("Heures de début")}</legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  { v: "fixed", t: t("À la suite"), d: t("Les créneaux s'enchaînent selon la durée de la prestation (9:00, 9:45, 10:30…).") },
                  { v: "interval", t: t("À intervalle régulier"), d: t("Un départ possible toutes les N minutes, quelle que soit la durée.") },
                ].map((o) => (
                  <label key={o.v} className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${mode === o.v ? "border-accent ring-1 ring-accent" : "border-border hover:border-border-strong"}`}>
                    <input type="radio" name="slotMode" value={o.v} checked={mode === o.v} onChange={() => setMode(o.v as R["slotMode"])} className="mt-0.5 size-4 accent-[var(--accent)]" />
                    <span>
                      <span className="block text-sm font-semibold">{o.t}</span>
                      <span className="mt-0.5 block text-sm text-muted">{o.d}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {mode === "interval" ? (
              <Field label={t("Un départ toutes les")} htmlFor="slotIntervalMin">
                <Select id="slotIntervalMin" name="slotIntervalMin" defaultValue={String(r.slotIntervalMin)} className="sm:max-w-xs">
                  {[5, 10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}
                </Select>
              </Field>
            ) : (
              <input type="hidden" name="slotIntervalMin" value={r.slotIntervalMin} />
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" hidden={!showBuffers}>
              <Field label={t("Temps de battement avant")} htmlFor="bufferBeforeMin" hint={t("Préparation avant chaque rendez-vous.")}>
                <Select id="bufferBeforeMin" name="bufferBeforeMin" defaultValue={String(r.bufferBeforeMin)}>
                  {BUFFERS.map((m) => <option key={m} value={m}>{m ? `${m} min` : t("Aucun")}</option>)}
                </Select>
              </Field>
              <Field label={t("Temps de battement après")} htmlFor="bufferAfterMin" hint={t("Rangement, désinfection, notes…")}>
                <Select id="bufferAfterMin" name="bufferAfterMin" defaultValue={String(r.bufferAfterMin)}>
                  {BUFFERS.map((m) => <option key={m} value={m}>{m ? `${m} min` : t("Aucun")}</option>)}
                </Select>
              </Field>
            </div>
          </Section>

          <Section title={t("Quand peut-on réserver ?")} description={t("S'applique uniquement aux réservations en ligne.")}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Field label={t("Délai minimum avant un rendez-vous")} htmlFor="minLeadSel" error={err.minLeadMin} hint={t("Pour avoir le temps de vous préparer.")}>
                  <Select id="minLeadSel" value={lead} onChange={(e) => setLead(e.target.value)}>
                    {LEADS.map((o) => <option key={o.v} value={o.v}>{t(o.l)}</option>)}
                    <option value="custom">{t("Personnalisé…")}</option>
                  </Select>
                </Field>
                {lead === "custom" ? (
                  <label className="flex items-center gap-2 text-sm">
                    <Input name="minLeadHours" type="number" min={0} max={336} step={0.5} defaultValue={r.minLeadMin != null ? r.minLeadMin / 60 : 3} className="w-24" aria-label={t("Délai en heures")} />
                    {t("heures avant le créneau")}
                  </label>
                ) : (
                  <input type="hidden" name="minLeadMin" value={lead} />
                )}
              </div>
              <div className="space-y-2">
                <Field label={t("Réservable jusqu'à")} htmlFor="horizonSel" error={err.horizonDays}>
                  <Select id="horizonSel" value={horizon} onChange={(e) => setHorizon(e.target.value)}>
                    {HORIZONS.map((o) => <option key={o.v} value={o.v}>{t(o.l)}</option>)}
                    <option value="custom">{t("Personnalisé…")}</option>
                  </Select>
                </Field>
                {horizon === "custom" ? (
                  <label className="flex items-center gap-2 text-sm">
                    <Input name="horizonDays" type="number" min={1} max={730} defaultValue={r.horizonDays ?? 45} className="w-24" aria-label={t("Horizon en jours")} />
                    {t("jours à l'avance")}
                  </label>
                ) : (
                  <input type="hidden" name="horizonDays" value={horizon} />
                )}
              </div>
            </div>
            <Field label={t("Annulation et déplacement en ligne")} htmlFor="cancelCutoff" error={err.cancelCutoffHours} hint={t("Passé ce délai, le client ne peut plus annuler ni déplacer lui-même : il doit vous contacter.")}>
              <Select id="cancelCutoff" name="cancelCutoffHours" defaultValue={r.cancelCutoffHours == null ? "none" : CUTOFFS.some((o) => o.v === String(r.cancelCutoffHours)) ? String(r.cancelCutoffHours) : "24"} className="sm:max-w-xs">
                {CUTOFFS.map((o) => <option key={o.v} value={o.v}>{t(o.l)}</option>)}
              </Select>
            </Field>
            <Toggle name="autoConfirm" defaultChecked={r.autoConfirm} label={t("Confirmer automatiquement les réservations")} description={t("Décoché : chaque réservation arrive en « demande à valider ».")} />
            <Toggle name="phoneRequired" defaultChecked={r.phoneRequired} label={t("Téléphone obligatoire")} description={t("Le client doit laisser un numéro pour réserver.")} />
            <Toggle name="waitlistEnabled" defaultChecked={r.waitlistEnabled} label={t("Liste d'attente")} description={t("Sur un jour complet, le client peut laisser son e-mail : il est prévenu automatiquement si une place se libère.")} />
            <Toggle name="allowOverbooking" defaultChecked={r.allowOverbooking} label={t("Autoriser la surréservation")} description={t("Deux rendez-vous sur le même créneau pour un même membre, à vos risques. Vaut pour les rendez-vous que vous créez vous-même.")} />
          </Section>

          <Section title={t("Regroupement des rendez-vous")} description={t("Idéal quand vous démarrez avec peu de clients : les créneaux proches d'un rendez-vous déjà pris sont mis en avant, pour éviter les journées découpées. Les autres restent réservables.")}>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" name="sgEnabled" checked={sg} onChange={(e) => setSg(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
              <span className="font-medium">{t("Mettre en avant les créneaux regroupés")}</span>
            </label>
            <div className={sg ? "space-y-4" : "hidden"}>
              <Field label={t("Fenêtre autour d'un rendez-vous")} htmlFor="sgWindow">
                <Select id="sgWindow" name="sgWindow" defaultValue={String(r.smartGrouping.windowHours)} className="sm:max-w-xs">
                  {[1, 2, 3, 4, 5, 6].map((h) => <option key={h} value={h}>{h} heure{h > 1 ? "s" : ""}</option>)}
                </Select>
              </Field>
              <div>
                <p className="mb-2 text-sm font-medium">{t("Uniquement ces jours")} <span className="font-normal text-muted">{t("(aucun = tous les jours)")}</span></p>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAYS.map(([d, l]) => (
                    <button key={d} type="button" aria-pressed={sgDays.includes(d)} onClick={() => setSgDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]))} className={`h-9 w-12 rounded-lg border text-sm font-medium ${sgDays.includes(d) ? "border-accent bg-accent text-accent-foreground" : "border-border-strong bg-surface text-muted hover:text-text"}`}>
                      {t(l)}
                    </button>
                  ))}
                </div>
                <input type="hidden" name="sgWeekdays" value={sgDays.join(",")} />
              </div>
            </div>
          </Section>

          <Section title={t("Question « première visite ? »")} description={t("Permet de proposer certaines prestations aux nouveaux clients seulement (ex. bilan initial).")}>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" name="fvEnabled" checked={fv} onChange={(e) => setFv(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
              <span className="font-medium">{t("Poser la question avant le choix de la prestation")}</span>
            </label>
            <div className={fv ? "space-y-4" : "hidden"}>
              <Field label={t("Question")} htmlFor="fvQuestion" error={err.fvQuestion}>
                <Input id="fvQuestion" name="fvQuestion" defaultValue={r.firstVisitQuestion.question} maxLength={140} />
              </Field>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label={t("Réponse « nouveau client »")} htmlFor="fvNew">
                  <Input id="fvNew" name="fvNew" defaultValue={r.firstVisitQuestion.newLabel} maxLength={60} />
                </Field>
                <Field label={t("Réponse « déjà venu »")} htmlFor="fvExisting">
                  <Input id="fvExisting" name="fvExisting" defaultValue={r.firstVisitQuestion.existingLabel} maxLength={60} />
                </Field>
              </div>
            </div>
          </Section>
        </>
      )}
    </SettingsForm>
  );
}
