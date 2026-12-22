import { currentContext } from "@/server/context";
import { subscribeChat } from "@/server/realtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Flux temps réel des tâches (Server-Sent Events) : « quelque chose a changé », rien de plus. */
export async function GET(req: Request) {
  const ctx = await currentContext();
  if (!ctx || !ctx.canApp("taches")) return new Response(null, { status: 401 });
  // Le serveur répond-il ? Demandé avant une relève lente (voir TodoLive).
  if (new URL(req.url).searchParams.has("ping")) return new Response(null, { status: 204 });
  const enc = new TextEncoder();
  let unsub: (() => void) | null = null;
  let beat: ReturnType<typeof setInterval> | null = null;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (s: string) => { try { controller.enqueue(enc.encode(s)); } catch { /* flux fermé */ } };
      send("retry: 3000\n\n");
      unsub = await subscribeChat(ctx.business.id, ctx.member.id, (e) => { if (e.k === "todo") send("data: 1\n\n"); });
      beat = setInterval(() => send(": ok\n\n"), 25_000);
      req.signal.addEventListener("abort", () => {
        unsub?.();
        if (beat) clearInterval(beat);
        try { controller.close(); } catch { /* déjà fermé */ }
      });
    },
    cancel() {
      unsub?.();
      if (beat) clearInterval(beat);
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
}
