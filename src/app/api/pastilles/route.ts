import { otherBusinesses } from "@/server/other-businesses";

export const dynamic = "force-dynamic";

/** Ce qui attend la personne dans ses autres entreprises : un nombre par entreprise. */
export async function GET() {
  return Response.json(Object.fromEntries((await otherBusinesses()).map((b) => [b.id, b.n])), { headers: { "Cache-Control": "no-store" } });
}
