"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { formatNiss, validNiss } from "@/lib/niss";
import { savePatientIdentity } from "@/server/actions/physio";

export type PatientIdentity = { niss: string; birthDate: string; sex: string; mutuality: string; mutualityNumber: string; prescriberName: string; prescriberInami: string; gpName: string; gpInami: string; ct1: string; ct2: string; language: string; archived: boolean };

const MUTUALITIES = ["Mutualité chrétienne (MC)", "Solidaris", "Partenamut", "Mutualité libérale", "Mutualités Libres (Helan, Partena…)", "Mutualité neutre", "CAAMI / HZIV", "HR Rail", "Autre"];

const MEDICAL = ["prescriberName", "prescriberInami", "gpName", "gpInami"] as const;
const ADMIN = ["niss", "birthDate", "sex", "language", "mutuality", "mutualityNumber", "ct1", "ct2"] as const;

/**
 * Fiche patient (soins), en deux écrans : identité et mutuelle (NISS unique dans l'établissement), puis ses médecins.
 * L'enregistrement porte sur toute l'identité : les champs de l'autre écran partent tels quels, cachés.
 */
export function PatientIdentityForm({ customerId, initial, canManage, part }: { customerId: string; initial: PatientIdentity; canManage: boolean; part: "identite" | "medecins" }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [niss, setNiss] = useState(initial.niss ? formatNiss(initial.niss) : "");
  const [pending, start] = useTransition();
  const nissBad = niss.replace(/\D/g, "").length === 11 && !validNiss(niss);
  return (
    <Card>
      {part === "medecins" ? <CardHeader title="Ses médecins" /> : null}
      <form
        className="space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = Object.fromEntries(new FormData(e.currentTarget));
          setMsg(null);
          start(async () => {
            const r = await savePatientIdentity(customerId, fd);
            setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
          });
        }}
      >
        {(part === "identite" ? MEDICAL : ADMIN).map((k) => <input key={k} type="hidden" name={k} value={initial[k]} />)}
        <fieldset disabled={!canManage} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {part === "identite" ? (
            <>
              <Field label="NISS (registre national)" htmlFor="pi-niss" className="sm:col-span-2" error={nissBad ? "Clé de contrôle incorrecte." : undefined} hint="Au verso de la carte d'identité. Il remplit la date de naissance et le sexe, et il est chiffré.">
                <Input id="pi-niss" name="niss" value={niss} onChange={(e) => setNiss(e.target.value)} inputMode="numeric" placeholder="85.07.30-033.28" autoComplete="off" />
              </Field>
              <Field label="Date de naissance" htmlFor="pi-birth"><Input id="pi-birth" name="birthDate" type="date" defaultValue={initial.birthDate} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Sexe" htmlFor="pi-sex"><Select id="pi-sex" name="sex" defaultValue={initial.sex}><option value="">—</option><option value="F">F</option><option value="M">M</option><option value="X">X</option></Select></Field>
                <Field label="Langue" htmlFor="pi-lang"><Select id="pi-lang" name="language" defaultValue={initial.language}><option value="">—</option><option value="fr">FR</option><option value="nl">NL</option><option value="de">DE</option><option value="en">EN</option></Select></Field>
              </div>
              <h2 className="mt-3 text-lg font-semibold sm:col-span-2">Mutuelle</h2>
              <Field label="Mutuelle" htmlFor="pi-mut"><Input id="pi-mut" name="mutuality" list="pi-mut-list" defaultValue={initial.mutuality} maxLength={80} /></Field>
              <datalist id="pi-mut-list">{MUTUALITIES.map((m) => <option key={m} value={m} />)}</datalist>
              <Field label="N° d'affiliation (facultatif)" htmlFor="pi-mutn"><Input id="pi-mutn" name="mutualityNumber" defaultValue={initial.mutualityNumber} maxLength={40} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="CT1" htmlFor="pi-ct1"><Input id="pi-ct1" name="ct1" defaultValue={initial.ct1} maxLength={3} inputMode="numeric" pattern="\d{0,3}" /></Field>
                <Field label="CT2" htmlFor="pi-ct2"><Input id="pi-ct2" name="ct2" defaultValue={initial.ct2} maxLength={3} inputMode="numeric" pattern="\d{0,3}" /></Field>
              </div>
            </>
          ) : (
            <>
              <Field label="Médecin prescripteur" htmlFor="pi-presc"><Input id="pi-presc" name="prescriberName" defaultValue={initial.prescriberName} maxLength={120} placeholder="Dr Dupont" /></Field>
              <Field label="Son n° INAMI" htmlFor="pi-presci"><Input id="pi-presci" name="prescriberInami" defaultValue={initial.prescriberInami} maxLength={20} inputMode="numeric" placeholder="1-23456-78-901" /></Field>
              <Field label="Médecin généraliste" htmlFor="pi-gp"><Input id="pi-gp" name="gpName" defaultValue={initial.gpName} maxLength={120} /></Field>
              <Field label="Son n° INAMI" htmlFor="pi-gpi"><Input id="pi-gpi" name="gpInami" defaultValue={initial.gpInami} maxLength={20} inputMode="numeric" /></Field>
            </>
          )}
        </fieldset>
        {msg ? <p className={`text-sm ${msg.ok ? "text-success" : "text-danger"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p> : null}
        {canManage ? (
          <div className="flex justify-end"><Button type="submit" loading={pending} disabled={nissBad}>Enregistrer</Button></div>
        ) : null}
      </form>
    </Card>
  );
}
