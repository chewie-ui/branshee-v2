"use client";

import { useOptimistic } from "react";

type Base = { id: string };
type Op<T> = { add: T } | { id: string; set: Partial<T> };

/**
 * Les tâches telles qu'elles seront une fois l'action finie : l'écran répond au clic, sans attendre le serveur.
 * Si l'action échoue, React revient automatiquement à ce que dit le serveur.
 */
export function useTasks<T extends Base>(tasks: T[]) {
  return useOptimistic(tasks, (list: T[], op: Op<T>) => "add" in op
    ? list.some((x) => x.id === op.add.id) ? list : [...list, op.add]
    : list.map((x) => (x.id === op.id ? { ...x, ...op.set } : x)));
}
