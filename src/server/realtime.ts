import "server-only";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Temps réel de la messagerie : chaque message publié passe par Postgres (NOTIFY), ce qui relie tous les
 * serveurs (skydev.be, branshee.com) ; chaque serveur le pousse aux navigateurs abonnés (SSE).
 * L'évènement ne contient que l'identifiant du salon : le contenu se lit ensuite avec les droits du membre.
 */
/** `k` absent : messagerie. « todo » : une tâche de l'entreprise a changé (sans dire laquelle : la page se relit avec les droits du membre). */
/** « read » : `w` a lu le salon à `at`. « typing » : `w` est en train d'écrire (jamais enregistré). */
export type ChatEvent = { b: string; c: string; m?: string[]; k?: "todo" | "read" | "typing"; w?: string; at?: string };
type Sub = { memberId: string; fn: (e: ChatEvent) => void };

const CHANNEL = "sky_chat";
const g = globalThis as unknown as { skyRealtime?: { subs: Map<string, Set<Sub>>; ready: Promise<void> | null } };
const hub = (g.skyRealtime ??= { subs: new Map(), ready: null });

function start() {
  if (hub.ready) return hub.ready;
  const url = process.env.DATABASE_URL;
  if (!url) return Promise.resolve();
  const listener = postgres(url, { max: 1 });
  hub.ready = listener
    .listen(CHANNEL, (payload) => {
      let e: ChatEvent;
      try { e = JSON.parse(payload) as ChatEvent; } catch { return; }
      for (const s of hub.subs.get(e.b) ?? []) if (!e.m || e.m.includes(s.memberId)) s.fn(e);
    })
    .then(() => undefined)
    .catch((err) => { console.error("[realtime] écoute impossible", err); hub.ready = null; });
  return hub.ready;
}

/** Abonne un membre aux évènements de son entreprise ; renvoie la fonction de désabonnement. */
export async function subscribeChat(businessId: string, memberId: string, fn: (e: ChatEvent) => void) {
  await start();
  const sub = { memberId, fn };
  const set = hub.subs.get(businessId) ?? new Set<Sub>();
  set.add(sub);
  hub.subs.set(businessId, set);
  return () => {
    set.delete(sub);
    if (!set.size) hub.subs.delete(businessId);
  };
}

/** Prévient les membres concernés qu'un salon a changé (nouveau message, message supprimé). */
export async function publishChat(e: ChatEvent) {
  await db.execute(sql`select pg_notify(${CHANNEL}, ${JSON.stringify(e)})`).catch(() => {});
}

/** Une tâche a changé : les écrans ouverts de l'entreprise se mettent à jour tout de suite. */
export const publishTodo = (businessId: string) => publishChat({ b: businessId, c: "", k: "todo" });
