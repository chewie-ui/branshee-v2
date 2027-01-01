"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { TRUST_DAYS } from "@/lib/admin-trust";
import { cn } from "@/lib/cn";
import { askAdminIpCode, confirmAdminCode, confirmAdminIp, finishAdminTwoFactor, startAdminTwoFactor } from "@/server/actions/admin-security";

export function AdminGateForm({ step, email }: { step: "ip" | "setup" | "code"; email: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [trust, setTrust] = useState(false);
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [sent, setSent] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const FAIL = { ok: false as const, error: "Connexion perdue : réessayez." };
  const begin = () => start(async () => {
    setMsg(null);
    if (step === "ip") {
      const r = await askAdminIpCode().catch(() => FAIL);
      if (r.ok) setSent(true);
      setMsg({ ok: r.ok, text: r.ok ? r.message ?? "" : r.error });
    } else {
      const r = await startAdminTwoFactor().catch(() => FAIL);
      if (r.ok) setSetup(r); else setMsg({ ok: false, text: r.error });
    }
  });
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await (step === "ip" ? confirmAdminIp(code) : step === "setup" ? finishAdminTwoFactor(setup!.secret, code) : confirmAdminCode(code, trust)).catch(() => FAIL);
      setCode("");
      if (r.ok) router.refresh(); else setMsg({ ok: false, text: r.error });
    });
  };
  const asking = step === "code" || (step === "ip" ? sent : !!setup);
  return (
    <div className="space-y-4">
      {msg ? <p className={cn("rounded-lg px-3 py-2.5 text-sm", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{msg.text}</p> : null}
      {setup ? (
        <div className="space-y-3 text-center text-sm">
          <p>1. Installez Google Authenticator. 2. Appuyez sur « + » et scannez ce code.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="QR code à scanner avec Google Authenticator" width={220} height={220} className="mx-auto rounded-lg bg-white" />
          <p className="text-muted">Pas de caméra ? Tapez cette clé : <code className="break-all text-text">{setup.secret}</code></p>
          <p className="rounded-lg bg-warning-soft px-3 py-2 text-warning">Gardez cette clé en lieu sûr : elle sert si vous perdez votre téléphone.</p>
        </div>
      ) : null}
      {asking ? (
        <form onSubmit={send} className="space-y-4">
          <Field label={step === "ip" ? `Code reçu sur ${email}` : "Code à 6 chiffres"} htmlFor="admin-code">
            <Input id="admin-code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus className="h-12 text-center text-lg tracking-[0.4em]" />
          </Field>
          {step === "code" ? (
            <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
              <input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-(--accent)" />
              <span>Faire confiance à cet appareil pendant {TRUST_DAYS} jours<span className="block text-muted">Uniquement sur votre propre appareil, protégé par un code ou un mot de passe.</span></span>
            </label>
          ) : null}
          <Button type="submit" loading={pending} className="h-11 w-full">Valider</Button>
        </form>
      ) : <Button onClick={begin} loading={pending} className="h-11 w-full">{step === "ip" ? "Recevoir un code par e-mail" : "Activer avec Google Authenticator"}</Button>}
    </div>
  );
}
