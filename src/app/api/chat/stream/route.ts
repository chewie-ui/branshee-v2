import { currentContext } from "@/server/context";
import { subscribeChat } from "@/server/realtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Flux temps réel de la messagerie (Server-Sent Events) : « tel salon a changé ». */
export async function GET(req: Request) {
  const ctx = await currentContext();
  if (!ctx || !ctx.canApp("messagerie")) return new Response(null, { status: 401 });
  const enc = new TextEncoder();
  let unsub: (() => void) | null = null;
  let beat: ReturnType<typeof setInterval> | null = null;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (s: string) => { try { controller.enqueue(enc.encode(s)); } catch { /* flux fermé */ } };
      send("retry: 3000\n\n");
      unsub = await subscribeChat(ctx.business.id, ctx.member.id, (e) => e.k === "todo" || send(`data: ${JSON.stringify({ c: e.c, k: e.k, w: e.w, at: e.at })}\n\n`));
      // Coupé pendant l'abonnement : l'événement « abort » est déjà passé, on se désabonne tout de suite.
      if (req.signal.aborted) { unsub(); unsub = null; return; }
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
