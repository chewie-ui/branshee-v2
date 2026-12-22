"use server";

import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { customers, salesDocuments } from "@/db/schema";
import { eur } from "@/lib/orders";
import { requireContext } from "@/server/context";

export type SearchHit = { kind: "client" | "invoice" | "quote" | "credit"; href: string; label: string; sub: string };

/** Barre « Chercher » : clients et factures de l'entreprise, seulement ce que la personne a le droit de voir. */
export async function searchBusiness(raw: string): Promise<SearchHit[]> {
  const ctx = await requireContext(undefined, { allowLocked: true });
  const q = String(raw ?? "").trim().slice(0, 80);
  if (q.length < 2) return [];
  const like = `%${q.replace(/[%_\\]/g, (c) => "\\" + c)}%`;
  const b = ctx.business.id;
  const [people, docs] = await Promise.all([
    ctx.can("customers.view") && ctx.canApp("clients")
      ? db.select({ id: customers.id, name: customers.fullName, company: customers.companyName, email: customers.email, phone: customers.phone }).from(customers)
          .where(and(eq(customers.businessId, b), or(ilike(customers.fullName, like), ilike(customers.companyName, like), ilike(customers.email, like), ilike(customers.phone, like))))
          .orderBy(customers.fullName).limit(5)
      : [],
    ctx.can("invoices.view") && ctx.canApp("compta")
      ? db.select({ id: salesDocuments.id, type: salesDocuments.docType, number: salesDocuments.number, cents: salesDocuments.ttcCents, name: sql<string | null>`coalesce(${salesDocuments.client}->>'name', ${customers.companyName}, ${customers.fullName})` }).from(salesDocuments)
          .leftJoin(customers, eq(customers.id, salesDocuments.customerId))
          .where(and(eq(salesDocuments.businessId, b), or(ilike(salesDocuments.number, like), sql`${salesDocuments.client}->>'name' ilike ${like}`, ilike(customers.fullName, like), ilike(customers.companyName, like))))
          .orderBy(desc(salesDocuments.createdAt)).limit(5)
      : [],
  ]);
  return [
    ...people.map((p): SearchHit => ({ kind: "client", href: `/app/clients/${p.id}`, label: p.company || p.name, sub: [p.company ? p.name : null, p.phone || p.email].filter(Boolean).join(" · ") })),
    ...docs.map((d): SearchHit => ({ kind: d.type === "quote" ? "quote" : d.type === "credit" ? "credit" : "invoice", href: `/app/factures/${d.id}`, label: [d.number, d.name].filter(Boolean).join(" · ") || "Brouillon", sub: eur(d.cents) })),
  ];
}
