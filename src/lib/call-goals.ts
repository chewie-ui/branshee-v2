export type Goal = { id: string; name: string; amountCents: number };
export type GoalSettings = { netCents: number; callsPerClient: number };
export type GoalView = Goal & { clients: number; calls: number; clientsDone: number; callsLeft: number; state: "done" | "now" | "next" };

/**
 * Chaque objectif = clients qu'il faut pour le payer, puis appels qu'il faut en moyenne pour les trouver.
 * Les appels et les clients remplissent les objectifs dans l'ordre. Un objectif est atteint quand ses CLIENTS sont là :
 * les appels ne sont qu'une moyenne, le compteur s'arrête donc à 0 sans mentir.
 */
export function goalsView(goals: Goal[], s: GoalSettings, calls: number, clientCalls: number[]): GoalView[] {
  let signed = 0, base = 0, current = false;
  return goals.map((g) => {
    const need = Math.max(1, Math.ceil(g.amountCents / Math.max(1, s.netCents)));
    const total = need * s.callsPerClient;
    const got = Math.min(need, clientCalls.length - signed); signed += got;
    // Un client trouvé plus vite que la moyenne : le compteur suivant part de cet appel-là.
    if (got >= need) { base = clientCalls[signed - 1]!; return { ...g, clients: need, calls: total, clientsDone: got, callsLeft: 0, state: "done" as const }; }
    const used = Math.min(total, Math.max(0, calls - base)); base += used;
    const state = current ? ("next" as const) : ("now" as const); current = true;
    return { ...g, clients: need, calls: total, clientsDone: got, callsLeft: total - used, state };
  });
}
