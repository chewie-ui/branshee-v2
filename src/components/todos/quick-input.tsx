"use client";

import { useId, useState, type Ref } from "react";
import { Hash, UserRound } from "lucide-react";
import { cn } from "@/lib/cn";
import { useT } from "@/components/app-locale";
import { mentionAt } from "@/lib/todos";

type Item = { id: string; name: string };

/**
 * Champ d'ajout de tâche qui complète les noms : « @ » propose les personnes, « # » les projets.
 * Tab, Entrée ou un clic met le nom ; les flèches choisissent ; Échap referme.
 */
export function QuickInput({ value, onValue, inputRef, people, projects = [], className, ...rest }: {
  value: string;
  onValue: (v: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  people: Item[];
  projects?: Item[];
  className?: string;
} & Omit<React.ComponentProps<"input">, "value" | "onChange" | "onKeyDown" | "onSelect" | "onBlur" | "ref">) {
  const t = useT();
  const listbox = useId();
  const [caret, setCaret] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const found = caret === null ? null : mentionAt(value, Math.min(caret, value.length), projects, people);
  const index = found ? Math.min(active, found.items.length - 1) : 0;

  const pick = (item: Item) => {
    if (!found || caret === null) return;
    const head = `${value.slice(0, found.start)}${found.sign}${item.name} `;
    onValue(head + value.slice(caret).replace(/^\s+/, ""));
    setCaret(null);
    setActive(0);
    // Après le rendu : le curseur se place juste derrière le nom, prêt pour la suite.
    requestAnimationFrame(() => { inputRef.current?.focus(); inputRef.current?.setSelectionRange(head.length, head.length); });
  };

  return (
    <div className="relative min-w-0 flex-1">
      <input
        {...rest}
        ref={inputRef as Ref<HTMLInputElement>}
        value={value}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={!!found}
        aria-controls={found ? listbox : undefined}
        aria-activedescendant={found ? `${listbox}-${index}` : undefined}
        className={cn("w-full", className)}
        // Le cadre autour du champ change déjà de couleur : pas de deuxième contour à l'intérieur.
        style={{ outline: "none" }}
        onChange={(e) => { onValue(e.target.value); setCaret(e.target.selectionStart); setActive(0); }}
        onBlur={() => setCaret(null)}
        onKeyDown={(e) => {
          if (!found || e.nativeEvent.isComposing) return;
          if (e.key === "Tab" && e.shiftKey) return;
          if (e.key === "Tab" || e.key === "Enter") { e.preventDefault(); pick(found.items[index]!); }
          else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setActive((index + (e.key === "ArrowDown" ? 1 : found.items.length - 1)) % found.items.length); }
          else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setCaret(null); }
        }}
      />
      {found ? (
        <ul id={listbox} role="listbox" aria-label={found.sign === "@" ? t("Personnes") : t("Listes")} className="absolute left-0 top-full z-30 mt-1 w-full min-w-48 max-w-xs overflow-hidden rounded-lg border border-border bg-surface py-1 shadow-lg">
          {found.items.map((x, i) => (
            <li
              key={x.id}
              id={`${listbox}-${i}`}
              role="option"
              aria-selected={i === index}
              // Garde le curseur dans le champ : sinon il perd le focus et la liste se ferme avant le clic.
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(x)}
              className={cn("flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm sm:min-h-9", i === index && "bg-surface-muted")}
            >
              {found.sign === "@" ? <UserRound className="size-4 shrink-0 text-muted" aria-hidden="true" /> : <Hash className="size-4 shrink-0 text-muted" aria-hidden="true" />}
              <span className="min-w-0 flex-1 truncate">{x.name}</span>
              {i === index ? <kbd className="hidden text-xs text-muted sm:inline">Tab</kbd> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
