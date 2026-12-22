export type JoinRow = { memberId: string; businessId: string; name: string; photoUrl: string | null; businessType: string | null; city: string | null; status: "active" | "invited" | "requested" | "refused" };

/** Suivi des demandes affichées : acceptée → active ; disparue → refusée ; nouvelle demande → ajoutée. */
export function followRequests(followed: JoinRow[], now: JoinRow[]): JoinRow[] {
  const kept = followed.map((f) => now.find((n) => n.businessId === f.businessId) ?? (f.status === "requested" ? { ...f, status: "refused" as const } : f));
  return [...now.filter((n) => n.status === "requested" && !followed.some((f) => f.businessId === n.businessId)), ...kept];
}
