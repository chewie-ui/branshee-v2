"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { useT } from "@/components/app-locale";
import { intlLocale } from "@/lib/i18n/app";
import { eventLine, shortDay } from "@/components/todos/event-line";
import { addComment, taskThread } from "@/server/actions/todos";

type Event = { id: string; kind: string; body: string | null; meta: Record<string, string | null> | null; memberId: string | null; author: string; at: string };

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
}

/**
 * Le fil d'une tâche : ce que l'équipe s'écrit et ce qui a changé, dans l'ordre.
 * Les deux au même endroit, parce qu'un « pourquoi c'est en retard » se lit à côté du changement de date.
 */
export function TaskThread({ taskId, team, lists }: { taskId: string; team: { id: string; name: string }[]; lists: { id: string; name: string }[] }) {
  const t = useT();
  const [events, setEvents] = useState<Event[] | null>(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const load = useCallback(async () => {
    const r = await taskThread(taskId).catch(() => ({ ok: false as const, error: t("Fil indisponible.") }));
    if (r.ok) setEvents(r.events);
    else setErr(r.error);
  }, [taskId, t]);
  // On recharge à l'ouverture et à chaque changement de tâche ; `alive` évite d'écrire
  // dans un panneau déjà refermé.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const r = await taskThread(taskId).catch(() => ({ ok: false as const, error: t("Fil indisponible.") }));
      if (!alive) return;
      if (r.ok) setEvents(r.events);
      else setErr(r.error);
    })();
    return () => { alive = false; };
  }, [taskId, t]);

  const time = (iso: string) => new Date(iso).toLocaleTimeString(intlLocale(t.locale), { hour: "2-digit", minute: "2-digit" });

  const send = () => {
    const body = text.trim();
    if (!body) return;
    start(async () => {
      setErr(null);
      const r = await addComment({ taskId, body }).catch(() => ({ ok: false as const, error: t("Envoi impossible.") }));
      if (!r.ok) return setErr(r.error);
      setText("");
      await load();
    });
  };

  return (
    <section aria-labelledby="td-thread" className="space-y-3">
      <h3 id="td-thread" className="text-sm font-semibold">{t("Discussion et historique")}</h3>
      {events === null ? (
        <p className="flex items-center gap-2 text-sm text-muted" role="status"><Loader2 className="size-4 animate-spin" aria-hidden="true" />{t("Chargement…")}</p>
      ) : events.length === 0 ? (
        <p className="text-sm text-muted">{t("Aucun message pour l'instant. Écrivez à l'équipe ci-dessous.")}</p>
      ) : (
        <ul className="space-y-3">
          {events.map((e) =>
            e.kind === "comment" ? (
              <li key={e.id} className="flex gap-2">
                <span aria-hidden="true" className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-muted text-[11px] font-semibold">{initials(e.author)}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted"><span className="font-medium text-text">{e.author || t("Quelqu'un")}</span> · {shortDay(e.at, t)} {time(e.at)}</p>
                  <p className="whitespace-pre-wrap break-words text-sm">{e.body}</p>
                </div>
              </li>
            ) : (
              <li key={e.id} className="flex gap-2 pl-9 text-xs text-muted">
                <span className="min-w-0 flex-1"><span className="font-medium">{e.author || t("Quelqu'un")}</span> {eventLine(e, t, team, lists)} · {shortDay(e.at, t)} {time(e.at)}</span>
              </li>
            ),
          )}
        </ul>
      )}
      <div className="space-y-2">
        <label htmlFor="td-msg" className="sr-only">{t("Écrire à l'équipe")}</label>
        <Textarea
          id="td-msg"
          rows={2}
          value={text}
          maxLength={2000}
          placeholder={t("Écrire à l'équipe…")}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); send(); } }}
        />
        {err ? <p className="text-sm text-danger" role="alert">{err}</p> : null}
        <Button size="sm" variant="secondary" icon={<Send className="size-4" aria-hidden="true" />} loading={pending} disabled={!text.trim()} onClick={send}>{t("Envoyer")}</Button>
      </div>
    </section>
  );
}
