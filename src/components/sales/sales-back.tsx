import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** Retour à la liste sur ordinateur ; sur téléphone, la flèche de la barre du haut fait la même chose. */
export const SalesBack = ({ label, href = "/app/ventes" }: { label: string; href?: string }) => (
  <Link href={href} className="mb-2 -ml-3 hidden min-h-11 items-center gap-2 rounded-full px-3 text-base font-medium text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent lg:inline-flex"><ArrowLeft className="size-5" aria-hidden="true" />{label}</Link>
);
