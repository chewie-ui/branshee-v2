import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";

/** Pièces communes aux pages de l'espace client. */
export const PILL = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-border-strong px-5 text-base font-semibold transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function EmptyCard({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text?: string; children?: ReactNode }) {
  return <Card className="p-8 text-center sm:p-10"><Icon className="mx-auto size-10 text-accent" aria-hidden="true" /><p className="mt-4 text-lg font-semibold">{title}</p>{text ? <p className="mx-auto mt-1 max-w-prose text-base text-balance text-muted">{text}</p> : null}{children ? <div className="mt-6">{children}</div> : null}</Card>;
}

/** Une liste dans une carte, avec son titre. */
export function ListCard({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return <Card id={id}><h2 className="px-5 pt-5 pb-2 text-lg font-semibold">{title}</h2><ul className="divide-y divide-border">{children}</ul></Card>;
}

/** Une ligne cliquable : de quoi il s'agit, une précision, et ce qu'il y a à droite. */
export function LinkRow({ href, lead, title, sub, right, external }: { href: string; lead?: ReactNode; title: string; sub?: ReactNode; right?: ReactNode; external?: boolean }) {
  const c = "flex min-h-18 items-center gap-4 px-5 py-3 transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";
  const body = <>{lead}<span className="min-w-0 flex-1"><span className="block text-base font-semibold break-words">{title}</span>{sub ? <span className="block text-base break-words text-muted">{sub}</span> : null}</span>{right}<ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" /></>;
  return <li>{external ? <a href={href} className={c}>{body}</a> : <Link href={href} className={c}>{body}</Link>}</li>;
}
export const IconLead = ({ icon: Icon, tone }: { icon: LucideIcon; tone?: "warning" | "success" }) => <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-[14px]", tone === "warning" ? "bg-warning-soft text-warning" : tone === "success" ? "bg-success-soft text-success" : "bg-accent-soft text-accent-soft-foreground")}><Icon className="size-6" aria-hidden="true" /></span>;
