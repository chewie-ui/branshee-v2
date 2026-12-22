"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { uploadBankKey } from "@/server/actions/admin-bank";

export function BankKeyForm({ replace }: { replace: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const send = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const fd = new FormData();
    fd.set("file", f);
    start(async () => {
      const r = await uploadBankKey(fd).catch(() => ({ ok: false as const, error: "Connexion perdue : réessayez." }));
      setMsg({ ok: r.ok, text: r.ok ? r.message : r.error });
      if (r.ok) router.refresh();
    });
  };
  return (
    <div className="space-y-2">
      <input ref={input} type="file" accept=".pem" className="sr-only" tabIndex={-1} aria-label="Clé .pem" onChange={send} />
      <Button loading={pending} icon={<KeyRound className="size-4" aria-hidden="true" />} onClick={() => input.current?.click()}>{replace ? "Remplacer la clé" : "Déposer le fichier .pem"}</Button>
      <p className="text-sm text-muted">Chiffrée sur le serveur, jamais réaffichée. Gardez le nom du fichier tel quel.</p>
      {msg ? <p className={cn("text-sm", msg.ok ? "text-success" : "text-danger")} role={msg.ok ? "status" : "alert"}>{msg.text}</p> : null}
    </div>
  );
}
